import hashlib, io, json, re, time, html, concurrent.futures, threading, os
from pathlib import Path
from urllib.parse import urlparse, quote, unquote
import requests
from PIL import Image, ImageOps, ImageDraw
import pytesseract
from ddgs import DDGS

ROOT=Path("gramsetu")
REQ=Path(os.environ.get("GRAMSETU_MANIFEST", str(ROOT/"FAST-IMAGE-WAVE-001.json")) )
OUT=ROOT/os.environ.get("GRAMSETU_OUTPUT_DIR", "fast-image-wave-001")
IMG=OUT/"images"
IMG.mkdir(parents=True,exist_ok=True)
manifest=json.loads(REQ.read_text(encoding="utf-8"))
BATCH=manifest.get("batch","FAST-IMAGE-WAVE-001")
OUT.mkdir(parents=True,exist_ok=True)
STOP=set("the and for from with of in at to by made actual product photo image india no company logo a an on set kit based natural organic premium online buy best price handmade plain unbranded isolated studio".split())
BAD=re.compile(r"watermark|logo|banner|sprite|icon|avatar|infographic|collage|poster|mockup|portrait|hairstyle|hair[- ]?color|anatomy|diagram|illustration|clipart|stock[- ]?image|stock photo|royalty free|vector|wallpaper|blouse guide|table design|company name|manufacturer in india|online buy|price and specification|recipe|explained|why [a-z]|blog header|stop snoring|church bells|catholic church",re.I)
# V4 quality gate: reject stock libraries and general marketplaces/vendor directories
# as image evidence. Keep this configurable via GRAMSETU_SOURCE_DENYLIST.
DEFAULT_DENYLIST={"dreamstime.com","freepik.com","vecteezy.com","pikbest.com","istockphoto.com","rawpixel.com","ftcdn.net","depositphotos.com","pngtree.com","stock.adobe.com","shutterstock.com","gettyimages.com","123rf.com","alamy.com","canstockphoto.com","bigstockphoto.com","stockvault.net","picfair.com","turbosquid.com","nicepng.com","pinterest.com","youtube.com","youtu.be"}
DENYLIST={x.strip().lower() for x in os.environ.get("GRAMSETU_SOURCE_DENYLIST",",".join(sorted(DEFAULT_DENYLIST))).split(",") if x.strip()}
NON_PRODUCT_SOURCE = re.compile(r"\b(?:facts?\.net|news|association|initiative|high jump|supply chain|identification system|pics? in hd|images? png|3d model|blog|how to|tutorial|guide|article|spoiler|tonight|wwe|scheme|athletics)\b|similarpng|pngitem|pngall|free transparent backgrounds|business making|making best out of waste|pulses processing|product category|category page",re.I)
NON_PRODUCT_SOURCE_EXTRA = re.compile(r"pixabay\.com/images/search|free (?:stock )?images?|stock photos?|stock images?|image search|search results|image gallery|combo pack|pack of [0-9]+|bundle pack|gift set|retail pack|packaging|\b(?:pouch|packet|sachet|carton|bottle|jar|box|bag|container|label|gift box|gift hamper|retail bottle|retail jar|200\s?kg|ibc|bulk drum|industrial drum)\b|honey background|watercolor|background png|biomedical.*waste|waste treatment plant|esg policy|agrierp\.com/company/esg",re.I)
KNOWN_BRAND_SOURCE = re.compile(r"\b(?:patanjali|cowpathy|hetha|sdf india|sdfindia|macwins|relishinc|modernist pantry|happy soils|vedalex|coracao|daraz|khuvi organics|hunters products|agrierp|aktivo|ikea)\b|hetha\.in|sdfindia\.co\.in",re.I)
def source_blocked(page_url,image_url):
    for value in (page_url or "", image_url or ""):
        host=(urlparse(value).hostname or "").lower()
        if any(host==d or host.endswith("."+d) for d in DENYLIST):
            return True
    return False
def material_evidence_required(item):
    raw=(item.get("product_name","")+" "+item.get("category_group","")).lower()
    return any(k in raw for k in ("गोमय","गोबर","gobar","gomay","panchagavya","पंचगव्य","gomutra","गोमूत्र"))
def has_material_evidence(item,title,page_url,image_url):
    if not material_evidence_required(item): return True
    evidence=norm(" ".join([title or "",page_url or "",image_url or ""]))
    terms={"gomay","gobar","cow dung","cow-dung","panchagavya","panchgavya","gomutra","cow urine","cow-urine"}
    return any(norm(t) in evidence for t in terms)
def norm(s):
    value=(s or "").lower()
    value=re.sub(r"[^a-z0-9]+"," ",value)
    return re.sub(r"\s+"," ",value).strip()
def passes_product_form_gate(item,title,page_url):
    raw_name=item.get("product_name","")
    n=norm(raw_name+" "+english_seed(raw_name))
    t=norm((title or "")+" "+urlparse(page_url or "").path.replace("-"," "))
    # Product-form gates: broad category overlap is insufficient for these SKUs.
    rules=[
      (("regenerative farming kit","regenerative agriculture kit"),("regenerative farming","regenerative agriculture","soil regeneration kit","soil health kit"),("microbit","electronics","smart farming kit","sensor kit","electronic kit")),
      (("premium gift hamper","gobar gift hamper"),("premium gift hamper","gobar gift hamper","cow dung gift hamper"),("gift box","gift packaging","gift hamper box")),
      (("bath gel","body wash","shower gel"),("bath gel","body wash","shower gel"),("dishwashing","dish washing","dishwash","utensil soap","dish washing soap")),
      (("hair tonic","panchagavya hair tonic"),("hair tonic","panchagavya hair tonic"),("hair oil","shampoo","conditioner")),
      (("yagya platform","yajna platform","havan platform"),("yagya platform","yajna platform","havan platform","havan altar"),("patanjali","retail box","packaging")),
      (("village wellness kit","panchagavya wellness kit"),("village wellness kit","panchagavya wellness kit","herbal wellness kit"),("gift box","gift hamper","product collection","panchagavya products")),
      (("toor dal","arhar dal","pigeon pea"),("toor dal","arhar dal","pigeon pea","split pigeon peas"),("yellow lentils","yellow split peas","generic pulses")),
      (("chana dal","split chickpea","split bengal gram"),("chana dal","split chickpea","split bengal gram"),("whole chickpea","whole chana","lentils nutrition","lentil nutrition")),
      (("cow dung acoustic panel","gobar acoustic panel","acoustic panel"),("cow dung acoustic panel","gobar acoustic panel","cow dung board","gobar board"),("acoustic guitar","guitar","soundproofing foam")),
      (("animal bedding","cow dung bedding","livestock bedding"),("animal bedding","cow dung bedding","livestock bedding"),("news article","animal husbandry news","editorial")),
      (("handmade carpet","handmade rug","gwalior rug"),("handmade carpet","handmade rug","gwalior rug","gwalior carpet"),("ikea","category","carpet collection")),
      (("barnyard millet","sama rice","samak"),("barnyard millet","sama rice","samak"),("raw paddy","paddy rice","rice flour")),
      (("foxtail millet","kangni","kakun"),("foxtail millet","kangni","kakun"),("foxtail millet flour","millet flour")),
      (("sattu","roasted gram flour","roasted chickpea flour"),("sattu","roasted gram flour","roasted chickpea flour"),("besan ladoo","prepared snack")),
      (("poha","flattened rice","beaten rice"),("poha","flattened rice","beaten rice"),("raw paddy","paddy rice","whole rice grain")),
      (("buttermilk","chaas","spiced buttermilk"),("buttermilk","chaas","spiced buttermilk"),("lassi","yogurt drink")),
      (("daliya","broken wheat","cracked wheat"),("daliya","broken wheat","cracked wheat"),("oats","oatmeal")),
      (("puffed rice","murmura","lai"),("puffed rice","murmura","lai"),("raw paddy","paddy rice","rice grain")),
      (("khoya","mawa","milk solids"),("khoya","mawa","milk solids"),("barfi","sweet shop","prepared sweet")),
      (("semolina","sooji","rava"),("semolina","sooji","rava"),("wheat flour","whole wheat")),
      (("maida","refined wheat flour"),("maida","refined wheat flour"),("whole wheat","atta")),
      (("cowpea","black eyed peas","lobia"),("cowpea","black eyed peas","lobia"),("chickpea flour","gram flour","besan")),
      (("vermicompost","worm compost"),("vermicompost","worm compost"),("compost machine","composting machine")),
      (("fenugreek seeds","methi dana"),("fenugreek seeds","methi dana","methi seed"),("fenugreek powder","fenugreek leaves","kasuri methi")),
      (("khandsari","raw cane sugar"),("khandsari","raw cane sugar"),("refined white sugar")),
      (("moth beans","matki"),("moth beans","matki"),("moong","mung","green gram")),
      (("hing mixture","asafoetida blend","asafoetida hing"),("hing","asafoetida"),("hing dispenser","hing container")),
      (("garam masala",),("garam masala",),("whole spice assortment","spice rack")),
      (("vegetable masala",),("vegetable masala",),("vegetable curry recipe","vegetable dish")),
      (("sambar masala",),("sambar masala",),("sambar recipe","prepared sambar")),
      (("namkeen masala","snack seasoning"),("namkeen masala","snack seasoning"),("ready snack","namkeen snack")),
      (("kitchen king masala",),("kitchen king masala",),("kitchen design","kitchenware")),
      (("papad","papadum","badi","wadi"),("papad","papadum","badi","wadi"),("papad making machine")),
      (("amla candy","gooseberry candy","amla murabba"),("amla candy","gooseberry candy","amla murabba","gooseberry preserve"),("fresh amla fruit","amla plant")),
      (("orange juice","orange squash"),("orange juice","orange squash"),("orange tree","orange fruit")),
      (("guava pulp","guava jam"),("guava pulp","guava jam"),("fresh guava fruit","guava tree")),
      (("custard apple pulp","sitaphal pulp"),("custard apple pulp","sitaphal pulp"),("whole custard apple fruit","custard apple tree")),
      (("idli dosa millet mix","idli mix","dosa mix"),("idli dosa millet mix","idli mix","dosa mix","millet mix"),("prepared idli","prepared dosa")),
      (("flaxseed oil","linseed oil"),("flaxseed oil","linseed oil"),("flax seed","flaxseed meal")),
      (("soybean oil",),("soybean oil",),("soybean seeds","soybean meal")),
      (("sesame jaggery chikki","til gur chikki"),("sesame jaggery chikki","til gur chikki","sesame chikki"),("sesame seeds","jaggery block")),
      (("sunflower oil",),("sunflower oil",),("sunflower seeds","sunflower seed")),
      (("pearl millet","bajra"),("pearl millet","bajra"),("pearl millet flour","bajra flour")),
      (("finger millet","ragi","mandua"),("finger millet","ragi","mandua"),("ragi flour","finger millet flour")),
      (("barley grain","barley"),("barley grain","barley"),("barley flour","barley malt")),
      (("glass cleaner",),("glass cleaner","window cleaner"),("glass cleaner spray bottle empty")),
      (("kitchen cleaner",),("kitchen cleaner","kitchen degreaser"),("kitchen cleaning service","cleaning machine")),
      (("bathroom cleaner",),("bathroom cleaner","bathroom cleaning liquid"),("bathroom cleaning service")),
      (("floor cleaner",),("floor cleaner","floor cleaning liquid"),("floor cleaning machine","floor cleaning service")),
      (("toilet cleaner",),("toilet cleaner","toilet cleaning liquid"),("toilet cleaning service")),
      (("hand wash","handwash"),("hand wash","handwash","liquid hand soap"),("hand wash station","handwashing guide")),
      (("dishwashing liquid","dishwash liquid","dish soap"),("dishwashing liquid","dishwash liquid","dish soap"),("dish rack","dishwasher machine")),
      (("liquid laundry detergent","liquid detergent"),("liquid laundry detergent","liquid detergent"),("detergent powder","washing machine")),
      (("multipurpose cleaner","all purpose cleaner"),("multipurpose cleaner","all purpose cleaner"),("cleaning service","cleaning machine")),
      (("herbal body wash",),("body wash","shower gel","body cleanser"),("gomutra ark","cow urine ark")),
      (("havan mix",),("havan mix","havan samagri","havan ingredients","homa mix"),("gobar uple","cow dung cake","fuel cake")),
      (("eco furniture board",),("furniture board","eco board","fiberboard","fibreboard","cow dung board"),("planter","grow pot","flower pot")),
      (("dairy nutrition mix",),("dairy nutrition mix","milk nutrition mix","dairy supplement mix"),("facts","article","blog","nutrition facts")),
      (("pooja kit","puja kit"),("pooja kit","puja kit","worship kit","prayer kit"),("diya only","single diya")),
      (("milk syrup base",),("milk syrup","dairy syrup","milk concentrate","milk base"),("almond milk orgeat","orgeat syrup")),
      (("sports nutrition base",),("sports nutrition","sports drink mix","sports protein blend"),("sports association","sports skills","community")),
      (("natural cow dung paint",),("cow dung paint","gobar paint","natural cow dung paint"),("upla","cow dung cake","fuel cake")),
      (("export incense base",),("incense base","dhoop base","incense powder","incense raw material"),("incense cone","dhoop cone","finished incense")),
      (("health drink base",),("health drink","health beverage","nutrition drink","health drink mix"),("health skills","health facts","article","blog")),
      (("premium havan kit",),("havan kit","hawan kit","havan set","hawan set"),("havan cups only","diya only","dhoop cone only")),
      (("diya decoration kit",),("diya decoration kit","diya set","decorated diya kit","diya craft kit"),("diya only","single diya")),
      (("eco art canvas",),("eco art canvas","cow dung canvas","gobar art canvas","canvas art"),("general collection","product collection")),
      (("eco packaging filler",),("packaging filler","packing filler","protective filler","packaging material"),("business article","news","blog","business making")),
      (("cow dung charcoal",),("cow dung charcoal","charcoal briquette","cow dung briquette","biochar"),("machine","briquetting machine")),
      (("cow dung wall panel",),("cow dung wall panel","gobar wall panel","decorative wall panel","wall panel"),("agnihotra yajna","yajna fuel")),
      (("filtered cow urine",),("filtered cow urine","filtered gomutra","gomutra filtered"),("bbc news","news article","shops in london")),
      (("wooden lacquer turned toy","wooden lacquer-turned toy"),("toy","spinning top","pull toy","wooden toy"),("rolling pin","kankavati","bowl","plate")),
      (("leather toy","leather puppet","leather toy puppet"),("leather toy","puppet","marionette","leather puppet"),("upholstery fabric","faux leather fabric","fabric for")),
      (("terracotta animal","folk toys","terracotta folk toy"),("terracotta toy","animal figurine","folk toy","clay animal","animal toy"),("pottery","flower pot","vase","terracotta pot")),
      (("lugda","traditional drape"),("lugda","saree","sari","garment drape","wearable drape"),("curtain","drape panel","window panel")),
      (("red chilli powder","red chili powder","chilli powder","chili powder"),("chilli powder","chili powder","ground chilli","ground chili"),("whole chilli","whole chili","dried whole")),
      (("jowar flour",),("jowar flour","sorghum flour","jowar"),("rice flour","rice powder")),
      (("moong dal","mung dal","moong","mung","green gram"),("moong","mung","green gram"),("masoor","red lentil")),
      (("pickle raw material","raw material for pickle"),("raw mango","pickle ingredients","pickle spice","raw pickle material","pickle masala"),("dill pickle","finished pickle","pickle bucket","pickled cucumber")),
      (("coffee creamer",),("coffee creamer","powder creamer","liquid creamer","non dairy creamer"),("ceramic","server","jug","pitcher","sauce vessel")),
      (("milk fudge",),("milk fudge","fudge","barfi","burfi","kalakand"),("milk facts","milk article","m is for milk")),
      (("chocolate ice cream",),("chocolate ice cream","frozen chocolate dessert"),("chocolate treat","brownie","keto treat")),
      (("white butter",),("white butter","butter"),("white png","transparent white","white background")),
      (("dairy protein base",),("dairy protein","milk protein","whey","casein"),("women protein powder","sports supplement","protein guide")),
      (("rasgulla base","chhena"),("chhena","chenna","paneer","curd cheese"),("rasgulla sweet","rasgulla recipe","finished rasgulla")),
      (("whipping cream",),("whipping cream","heavy cream","cream for whipping"),("whipped cream topping","ready whipped cream")),
      (("bamboo bird feeder",),("bird feeder","birdhouse","bird house"),("garden decor products","garden decor ideas")),
      (("embroidery cap","embroidered cap"),("embroidered cap","embroidery cap","threadwork cap","embroidered hat"),("plain cap","perforated hat")),
      (("gond painting","gond art"),("gond art","gond painting","tribal painting","folk painting"),("generic wood wall panel","natural wood art wall panel")),
      (("terracotta toys","terracotta home decor"),("terracotta toy","terracotta decor","terracotta figurine","clay figurine"),("pottery ideas","decor ideas","flower pot")),
      (("seasonal dal","grain combo","dal grain combo"),("dal combo","pulse combo","grain combo","lentil mix","pulses mix","mixed grains"),("processing equipment","pulses processing")),
      (("pharma grade gomutra base",),("gomutra base","cow urine base","cow urine extract","gomutra extract"),("ghanvati","tablet","capsule")),
      (("green gas pack",),("biogas kit","bio cng","compressed biogas","biogas cylinder"),("camping gas","propane","butane","lpg")),
      (("carbon credit energy unit",),("carbon credit certificate","carbon offset credit","carbon credit token"),("initiative","energy led","offset initiative")),
      (("green impact combo",),("green impact combo","impact combo kit","eco impact kit"),("impact driver","3d model","cordless tool")),
      (("university research pack",),("university research pack","research kit","laboratory kit","lab pack"),("wooden spoon","spoon","cutlery")),
      (("premium liquid bio fertilizer",),("liquid bio fertilizer","biofertilizer","bio fertilizer"),("ammonium sulphate","ammonium sulfate","chemical fertilizer","urea")),
      (("industrial microbial culture",),("microbial culture","bio culture","bacterial culture","industrial microbial"),("identification system","identification kit")),
      (("heritage panchgavya series",),("panchgavya series","panchgavya collection","heritage panchgavya"),("pain relief","single pain relief product")),
      (("gomutra mega value kit",),("gomutra kit","cow urine kit","mega value kit"),("gomutra cow urine","single bottle","ark bottle")),
      (("raw biogas",),("raw biogas","biogas raw gas","raw bio gas"),("wwe","tonight","spoiler","news")),
      (("sewage treatment activator",),("sewage treatment activator","effluent treatment bio activator","bio activator"),("separator","screw press","machine")),
      (("flower crop nutrient",),("flower crop nutrient","flowering plant fertilizer","flower nutrient"),("pics","photos","images","hd")),
      (("global horticulture pack",),("horticulture pack","nursery pack","garden input pack"),("energy","supply chain","crisis")),
      (("high value nursery input",),("nursery input","nursery plant nutrient","seedling input"),("high jump","athletics")),
      (("wooden furniture",),("furniture","chair","table","bed","cabinet","sofa","wardrobe","stool","bench","desk"),("spoon","cutlery","utensil")),
      (("nimadi dal pithi","dal pithi","pithi"),("dal pithi","nimadi pithi","pithi recipe"),("pulses processing","raw pulses","pulses category")),
      (("dal bafla","dal baati","dal bati","bafla"),("dal bafla","dal baati","dal bati","bafla"),("pulses processing","raw pulses","pulses category")),
      (("dal paniye","dal panniye","paniye"),("dal paniye","paniye","alirajpur dal"),("pulses processing","raw pulses","pulses category")),
      (("eco luxury range",),("eco luxury range","gobar luxury range","cow dung luxury range"),("business making","best out of waste","article","blog")),
      (("kadaknath chicken",),("kadaknath","black chicken"),("chicken feed","poultry equipment")),
      (("damoh gram",),("bengal gram","chickpea","gram"),("gram flour","besan")),
      (("cloth jacket","artisan jacket"),("jacket","coat","outerwear"),("fabric roll","fabric swatch")),
      (("resort decor pack","resort décor pack"),("resort decor pack","resort gift pack","decor pack","décor pack"),("gobar uple","cow dung cake","fuel cake")),
      (("panchgavya ultimate master kit",),("panchgavya ultimate master kit","ultimate master kit","panchgavya kit"),("wall hanging","om wall frame","single frame")),
      (("csr exhibition pack",),("csr exhibition pack","exhibition display pack","display pack","exhibition kit"),("uple","cow dung cake","fuel cake")),
      (("eco name plate","eco nameplate"),("eco name plate","eco nameplate","cow dung name plate","gobar name plate"),("generic cow dung products","product collection")),
      (("export retail pack",),("export retail pack","export pack","retail pack"),("raw cow dung","cow dung at","cow dung per piece")),
      (("flower vase",),("flower vase","vase"),("hanging flower pot","planter","flower pot")),
      (("sarafa food street assortment",),("food street assortment","street food assortment","food assortment"),("food consulting","training","consulting")),
      (("basmati rice",),("basmati rice","basmati"),("send sweets","sweet delivery","sweets to usa")),
      (("vehicle grade bio cng",),("vehicle grade bio cng","bio cng","compressed biogas"),("scheme","university","buses","news")),
    ]
    if "lacquerware" in n or "lacquer ware" in n:
        return (any(x in t for x in ("lacquerware","lacquer ware","lacquered wood","lacquer craft","lacquered craft"))
                and not any(x in t for x in ("brass","vajra","metal","bronze")))
    if "poha jalebi" in n or "jalebi poha" in n:
        return (any(x in t for x in ("poha","flattened rice","beaten rice")) and any(x in t for x in ("jalebi","imarti")) and not any(x in t for x in ("microscope","scientific image")))
    if "chhena" in n or "rasgulla base" in n:
        return any(x in t for x in ("chhena","chenna","paneer","curd cheese")) and not any(x in t for x in ("prepared rasgulla","rasgulla sweet","syrup balls"))
    for triggers,required,forbidden in rules:
        if any(norm(k) in n for k in triggers):
            if any(norm(k) in t for k in forbidden):
                return False
            return any(norm(k) in t for k in required)
    # Unsupported SKU product forms fail closed; generic token/category overlap
    # is never sufficient evidence to publish a candidate.
    return False

def toks(s): return {x for x in norm(s).split() if len(x)>2 and x not in STOP}
def ocr_tokens_with_conf(im):
    # Use word-level confidence so texture/noise hallucinations are not treated as brands.
    probe=im.copy()
    probe.thumbnail((1800,1800))
    if probe.width<900:
        scale=min(3,900/max(1,probe.width))
        probe=probe.resize((int(probe.width*scale),int(probe.height*scale)))
    data=pytesseract.image_to_data(probe,config="--oem 3 --psm 11",
        output_type=pytesseract.Output.DICT,timeout=8)
    tokens=[]
    for raw,confidence in zip(data.get("text",[]),data.get("conf",[])):
        token=str(raw or "").strip()
        try: conf=float(confidence)
        except (TypeError,ValueError): continue
        if conf<65 or not re.fullmatch(r"[A-Za-z]{3,}|[0-9]{3,}",token):
            continue
        if token.lower() in {"the","and","for","with","from","this","that"}:
            continue
        tokens.append({"text":token,"confidence":round(conf,1)})
    return tokens

def ocr_text(im):
    return [x["text"] for x in ocr_tokens_with_conf(im)]
HINDI_HINTS = {
    "गोबर":"cow dung gobar", "गोमूत्र":"cow urine gomutra", "पंचगव्य":"panchagavya",
    "दीया":"diya lamp", "दीपक":"diya lamp", "दही":"curd yogurt", "मक्खन":"butter",
    "घी":"ghee clarified butter", "दूध":"milk", "पनीर":"paneer cheese",
    "आटा":"flour", "गेहूँ":"wheat", "चावल":"rice", "धान":"paddy rice",
    "दाल":"lentils pulses", "चना":"chickpea gram", "चना दाल":"chana dal split chickpea split bengal gram", "अरहर":"arhar toor dal pigeon pea", "तुअर":"toor arhar dal pigeon pea", "छेना":"chhena chenna paneer curd cheese", "जलेबी":"jalebi Indian sweet", "मक्का":"maize corn", "ज्वार":"jowar sorghum", "मूंग":"moong mung green gram", "मूँग":"moong mung green gram", "लाल":"red", "पाउडर":"powder", "पिठी":"pithi", "बाफला":"bafla", "पानिये":"paniye",
    "कोदो":"kodo millet", "कुटकी":"kutki little millet", "महुआ":"mahua flower",
    "हल्दी":"turmeric", "अदरक":"ginger", "लहसुन":"garlic", "प्याज":"onion",
    "सरसों":"mustard", "राई":"mustard seed", "धनिया":"coriander",
    "इमली":"tamarind", "अचार":"pickle", "चटनी":"chutney", "मिर्च":"chilli chili",
    "बांस":"bamboo", "बाँस":"bamboo", "जूट":"jute", "टोकरी":"basket",
    "ट्रे":"tray", "कपड़ा":"fabric textile cloth", "साड़ी":"saree",
    "लकड़ी":"wood wooden", "मूर्ति":"statue figurine idol", "खिलौना":"toy",
    "चित्रकला":"painting art", "भित्ति":"wall mural", "मिट्टी":"terracotta clay",
    "घड़ा":"pot vessel", "थाली":"plate", "पानीपुरी":"pani puri golgappa",
    "गोलगप्पा":"golgappa pani puri", "पेड़ा":"peda Indian sweet",
    "रसगुल्ला":"rasgulla Indian sweet", "मेवा":"dry fruit nuts",
    "केला":"banana", "आंवला":"amla aonla Indian gooseberry",
    "सांवा":"barnyard millet sama millet samak rice vrat rice",
    "सामक":"barnyard millet sama millet samak rice vrat rice",
    "कंगनी":"foxtail millet kangni kakun",
    "काकुन":"foxtail millet kangni kakun",
    "सत्तू":"sattu roasted gram flour roasted chickpea flour",
    "ग्लास क्लीनर":"glass cleaner window cleaner",
    "छाछ":"buttermilk chaas",
    "मसाला छाछ":"spiced buttermilk masala chaas",
    "दलिया":"daliya broken wheat cracked wheat porridge",
    "किचन क्लीनर":"kitchen cleaner degreaser",
    "मुरमुरा":"puffed rice murmura",
    "लाई":"puffed rice lai",
    "खोया":"khoya mawa milk solids",
    "मावा":"khoya mawa milk solids",
    "सूजी":"semolina rava sooji",
    "मैदा":"maida refined wheat flour",
    "गुड़":"jaggery gur",
    "लोबिया":"cowpea black eyed peas lobia",
    "वर्मी कम्पोस्ट":"vermicompost worm compost",
    "मेथी दाना":"fenugreek seeds methi dana",
    "शक्कर":"sugar khandsari",
    "खांड":"khandsari raw cane sugar",
    "मटकी":"moth beans matki",
    "मोठ":"moth beans matki",
    "हींग मिश्रण":"asafoetida hing spice blend",
    "शहद":"honey",
    "गरम मसाला":"garam masala Indian spice blend",
    "सब्जी मसाला":"vegetable masala spice mix",
    "सांभर मसाला":"sambar masala spice blend",
    "नमकीन मसाला":"namkeen masala snack seasoning",
    "किचन किंग":"kitchen king masala spice blend",
    "पापड़":"papad papadum",
    "बड़ी":"wadi badi lentil dumplings",
    "आँवला कैंडी":"amla candy gooseberry candy",
    "मुरब्बा":"amla murabba gooseberry preserve",
    "संतरा जूस":"orange juice",
    "स्क्वैश":"orange squash fruit concentrate",
    "अमरूद पल्प":"guava pulp",
    "जैम":"guava jam",
    "सीताफल पल्प":"custard apple pulp sitaphal pulp",
    "बाजरा":"pearl millet bajra",
    "रागी":"finger millet ragi",
    "मंडुआ":"finger millet mandua",
    "जौ":"barley grain",
    "फ्लोर क्लीनर":"floor cleaner",
    "टॉयलेट क्लीनर":"toilet cleaner",
    "हैंडवॉश":"hand wash liquid soap",
    "डिशवॉश लिक्विड":"dishwashing liquid dish soap",
    "लिक्विड डिटर्जेंट":"liquid laundry detergent",
    "बाथरूम क्लीनर":"bathroom cleaner",
    "मल्टीपर्पज क्लीनर":"multipurpose cleaner all purpose cleaner",
    "टमाटर प्यूरी":"tomato puree",
    "टमाटर सॉस":"tomato sauce ketchup",
    "इडली":"idli",
    "डोसा":"dosa",
    "मिलेट मिक्स":"millet mix",
    "अलसी तेल":"flaxseed oil linseed oil",
    "सोयाबीन तेल":"soybean oil",
    "तिल":"sesame seed til",
    "चिक्की":"chikki brittle",
    "सूरजमुखी तेल":"sunflower oil",
    "पोहा":"poha flattened rice beaten rice",
    "धान":"paddy rice",
}
ALIAS_RULES = [
    ("pani puri", "golgappa Indian street food hollow puri"),
    ("golgappa", "pani puri Indian snack"),
    ("gomutra", "cow urine ark distillate extract"),
    ("cow urine", "gomutra ark distillate"),
    ("gobar", "cow dung product"),
    ("cow dung", "gobar product"),
    ("panchagavya", "panchgavya cow based formulation"),
    ("kodo", "kodo millet grain flour"),
    ("kutki", "little millet grain flour"),
    ("aonla", "amla Indian gooseberry"),
    ("mahua", "mahua flower food product"),
    ("banana fibre", "banana fiber handicraft woven natural fibre"),
    ("banana fiber", "banana fibre handicraft woven natural fibre"),
    ("teak", "teak wood timber grain"),
    ("chanderi", "Chanderi silk cotton textile fabric"),
    ("bagh print", "Bagh hand block printed textile fabric"),
    ("bell metal", "bell metal bronze brass craft"),
    ("terracotta", "terracotta clay handmade pottery"),
    ("wrought iron", "wrought iron metal wall decor"),
    ("serving tray", "wooden bamboo serving tray"),
    ("wall hanging", "handmade jute bamboo wall hanging"),
    ("diya", "earthen lamp clay diya"),
]
CATEGORY_HINTS = {
    "gobar":"cow dung gobar handmade product close up",
    "gomutra":"gomutra cow urine ark product close up",
    "panchagavya":"panchagavya cow based product photo",
    "biogas":"biogas plant digestate slurry gas equipment",
    "crafts":"Indian handmade artisan craft actual object photograph",
    "textiles":"handloom textile fabric weave product photograph",
    "dairy":"dairy food product actual food photograph",
    "local-food":"regional Indian food sweet snack actual product photograph",
    "spices":"Indian spice whole seed powder actual product photograph",
    "grains":"grain seed millet flour actual product photograph",
    "produce":"fresh or processed food produce actual product photograph",
    "homecare":"household cleaning liquid powder product photograph",
    "flours":"flour powder grain product photograph",
    "pulses":"whole pulses lentils grains product photograph",
    "pantry":"Indian pantry ingredient actual product photograph",
    "rural-enterprise":"rural Indian enterprise product actual object photograph",
    "services":"service equipment actual object photograph"
}
def english_seed(name):
    match=re.search(r"\(([^)]+)\)",name)
    if match: return match.group(1).strip()
    parts=re.findall(r"[A-Za-z0-9]+",name or "")
    lower=(name or "").lower()
    for hindi,english in HINDI_HINTS.items():
        if hindi in lower: parts.extend(english.split())
    seed=" ".join(dict.fromkeys(parts))
    return seed.strip() or name
def aliases_for(seed, name, category):
    low=(seed+" "+(name or "")).lower()
    parts=[]
    for key,value in ALIAS_RULES:
        if key in low: parts.append(value)
    # Explicit material/product-form synonyms; never turn category into SKU evidence.
    if any(k in low for k in ("bagh print","bagh block","बघ प्रिंट")):
        parts.append("Bagh hand block printed cotton fabric textile")
    if any(k in low for k in ("maheshwari","महेश्वरी")):
        parts.append("Maheshwari handloom saree dupatta silk cotton textile")
    if any(k in low for k in ("batik","बाटिक")):
        parts.append("Batik hand dyed wax resist printed textile")
    if any(k in low for k in ("chirounji","chironji","चिरौंजी")):
        parts.append("charoli Buchanania lanzan kernels almond-like edible seed")
    if any(k in low for k in ("damoh gram","roasted gram","भुना चना")):
        parts.append("roasted Bengal gram chana chickpea")
    if any(k in low for k in ("mustard seed","सरसों दाना","राई")):
        parts.append("whole mustard seeds rai sarson grain")
    if any(k in low for k in ("full cream milk","फुल क्रीम दूध")):
        parts.append("plain milk in glass jug bowl no carton")
    if any(k in low for k in ("flavoured milk","flavor milk","फ्लेवर मिल्क")):
        parts.append("flavoured milk beverage glass")
    if any(k in low for k in ("buttermilk","white butter","सफेद मक्खन")):
        parts.append("white cultured butter makhan")
    if any(k in low for k in ("paneer","पनीर")):
        parts.append("paneer fresh Indian cottage cheese block")
    if any(k in low for k in ("garlic powder","लहसुन पाउडर")):
        parts.append("dehydrated garlic powder spice")
    return " ".join(dict.fromkeys(parts))
def commons_image_search(query,limit=30,diagnostics=None):
    params={"action":"query","generator":"search","gsrsearch":query,"gsrnamespace":6,
            "gsrlimit":limit,"prop":"imageinfo","iiprop":"url|extmetadata",
            "iiurlwidth":1400,"format":"json"}
    for attempt in range(2):
        try:
            response=requests.get("https://commons.wikimedia.org/w/api.php",params=params,
                headers={"User-Agent":"Mozilla/5.0 (compatible; GramSetuImageBot/1.0)"},timeout=(6,12))
            response.raise_for_status()
            pages=(response.json().get("query") or {}).get("pages") or {}
            out=[]
            for page in pages.values():
                info=(page.get("imageinfo") or [{}])[0]
                image_url=info.get("url") or info.get("thumburl")
                title=str(page.get("title","")).removeprefix("File:")
                if not image_url or not title: continue
                ext=info.get("extmetadata") or {}
                page_url="https://commons.wikimedia.org/wiki/"+quote(str(page.get("title","")).replace(" ","_"))
                out.append({"image_url":image_url,"source_page_url":page_url,"title":title,
                    "license_name":(ext.get("LicenseShortName") or {}).get("value",""),
                    "license_url":(ext.get("LicenseUrl") or {}).get("value",""),
                    "artist":(ext.get("Artist") or {}).get("value","")})
            return out
        except Exception as exc:
            if diagnostics is not None:
                diagnostics.setdefault("Commons",[]).append(f"{type(exc).__name__}: {str(exc)[:180]}")
            time.sleep(0.5*(attempt+1))
    return []

def commons_file_page_image(page_url):
    """Resolve a curated Wikimedia Commons File page already present in the SKU master."""
    try:
        path=urlparse(page_url).path
        if "commons.wikimedia.org" not in (urlparse(page_url).hostname or "") or "/wiki/File:" not in path:
            return None
        file_title=unquote(path.split("/wiki/",1)[1]).replace("_"," ")
        if not file_title.startswith("File:"):
            file_title="File:"+file_title
        params={
            "action":"query","titles":file_title,"prop":"imageinfo",
            "iiprop":"url|extmetadata","iiurlwidth":1600,"format":"json"
        }
        response=requests.get(
            "https://commons.wikimedia.org/w/api.php",
            params=params,
            headers={"User-Agent":"Mozilla/5.0 (compatible; GramSetuImageBot/1.0)"},
            timeout=(8,20)
        )
        response.raise_for_status()
        pages=(response.json().get("query") or {}).get("pages") or {}
        for page in pages.values():
            info=(page.get("imageinfo") or [{}])[0]
            image_url=info.get("thumburl") or info.get("url")
            if not image_url:
                continue
            ext=info.get("extmetadata") or {}
            return {
                "image_url":image_url,
                "source_page_url":page_url,
                "title":str(page.get("title","")).removeprefix("File:"),
                "license_name":(ext.get("LicenseShortName") or {}).get("value",""),
                "license_url":(ext.get("LicenseUrl") or {}).get("value",""),
                "artist":(ext.get("Artist") or {}).get("value",""),
                "provider":"Wikimedia Commons manifest reference"
            }
    except Exception:
        return None
    return None

def openverse_image_search(query,limit=10,diagnostics=None,broad=False):
    """Openverse search; V2 broadens query filters and records provider failures."""
    params={"q":query[:200],"page_size":min(int(limit),20),
            "license_type":"all" if broad else "commercial","filter_dead":"true"}
    if not broad:
        params["category"]="photograph"
        params["size"]="large"
    for attempt in range(2):
        try:
            response=requests.get("https://api.openverse.org/v1/images/",params=params,
                headers={"User-Agent":"GramSetuImageBot/1.0 (openverse public API)"},timeout=(6,12))
            if response.status_code==429:
                if diagnostics is not None:
                    diagnostics.setdefault("Openverse",[]).append("HTTP 429 rate limited")
                time.sleep(1.5*(attempt+1)); continue
            response.raise_for_status()
            out=[]
            for item in (response.json().get("results") or []):
                image_url=item.get("url"); page_url=item.get("foreign_landing_url")
                title=item.get("title") or ""
                if not image_url or not page_url: continue
                tags=item.get("tags") or []
                tag_text=" ".join(str(t.get("name","")) if isinstance(t,dict) else str(t) for t in tags)
                out.append({"image_url":image_url,"source_page_url":page_url,"title":title,
                    "tags":tag_text,"license_name":item.get("license",""),
                    "license_url":item.get("license_url",""),"artist":item.get("creator",""),
                    "provider":item.get("provider","Openverse")})
            return out
        except Exception as exc:
            if diagnostics is not None:
                diagnostics.setdefault("Openverse",[]).append(f"{type(exc).__name__}: {str(exc)[:180]}")
            time.sleep(0.5*(attempt+1))
    return []


def commercial_license_eligible(value):
    """Allow known commercial-compatible CC/public-domain licenses for V2 preview sourcing."""
    v=norm(str(value or "")).replace(" ","").replace("-","").replace("_","")
    if any(x in v for x in ("noncommercial","noderivatives","samplingplus","nc","nd")):
        return False
    if v in {"pdm","publicdomain","publicdomainmark","by","bysa","ccby","ccbysa"}:
        return True
    return bool(re.fullmatch(r"(?:cc)?by(?:sa)?[0-9.]*",v) or
                re.fullmatch(r"cc0[0-9.]*",v) or
                re.fullmatch(r"publicdomainmark[0-9.]*",v))

def bing_image_search(query,limit=30):
    """Zero-cost Bing Images fallback; source and image metadata remain review-only."""
    params={"q":query,"form":"HDRSC3","first":"1","tsc":"ImageHoverTitle"}
    headers={
        "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        "Accept-Language":"en-US,en;q=0.9"
    }
    for attempt in range(2):
        try:
            response=requests.get(
                "https://www.bing.com/images/search",
                params=params,headers=headers,timeout=(6,12)
            )
            if response.status_code in (403,429):
                time.sleep(1.2*(attempt+1))
                continue
            response.raise_for_status()
            out=[]
            tags=re.findall(r"""<a\b[^>]*class=["'][^"']*\biusc\b[^"']*["'][^>]*>""",response.text,flags=re.I)
            for tag in tags:
                match=re.search(r"""\bm=(["'])(.*?)\1""",tag,flags=re.I)
                if not match:
                    continue
                try:
                    meta=json.loads(html.unescape(match.group(2)))
                except Exception:
                    continue
                image_url=meta.get("murl") or meta.get("imgurl")
                page_url=meta.get("purl") or image_url
                title=meta.get("t") or meta.get("desc") or ""
                if not image_url:
                    continue
                out.append({
                    "image_url":image_url,
                    "source_page_url":page_url or image_url,
                    "title":title,
                    "provider":"Bing Images",
                    "license_name":"",
                    "license_url":"",
                    "artist":""
                })
                if len(out)>=int(limit):
                    break
            return out
        except Exception:
            time.sleep(0.5*(attempt+1))
    return []

def passes_critical_identity_gate(name,title_tokens):
    low_name=norm(name)
    critical=[]
    if "bagh" in low_name or "बघ" in name:
        critical=[{"bagh"},{"print","printed","printing","block"}]
    elif "maheshwari" in low_name or "महेश्वरी" in name:
        critical=[{"maheshwari","maheshvari"}]
    elif "chironji" in low_name or "chirounji" in low_name or "चिरौंजी" in name:
        critical=[{"chironji","chirounji","charoli","buchanania"}]
    elif "garlic powder" in low_name or ("garlic" in low_name and "powder" in low_name) or ("लहसुन" in name and "पाउडर" in name):
        critical=[{"garlic"},{"powder"}]
    elif "paneer" in low_name or "पनीर" in name:
        critical=[{"paneer","chenna"}]
    elif "mustard" in low_name and ("seed" in low_name or "seeds" in low_name):
        critical=[{"mustard"},{"seed","seeds"}]
    elif "onion flakes" in low_name:
        critical=[{"onion"},{"flake","flakes"}]
    elif "ricotta" in low_name:
        critical=[{"ricotta"}]
    elif "cow ghee" in low_name or ("ghee" in low_name and "cow" in low_name):
        critical=[{"ghee"},{"cow"}]
    elif "bell metal" in low_name or "bell-metal" in low_name or "धोकरा" in name:
        critical=[{"bell","dhokra","dokra"},{"metal","bronze","brass"}]
    elif "cultured curd" in low_name or "दही" in name:
        critical=[{"curd","yogurt","yoghurt","dahi"}]
    elif "full cream milk" in low_name or "फुल क्रीम दूध" in name:
        critical=[{"milk"},{"full","cream","whole"}]
    elif "coffee milk" in low_name or "कॉफी दूध" in name:
        critical=[{"coffee"},{"milk"}]
    elif "jaggery syrup" in low_name or "गुड़ सिरप" in name:
        critical=[{"jaggery","gur"},{"syrup"}]
    elif "onion powder" in low_name:
        critical=[{"onion"},{"powder"}]
    elif "millet flakes" in low_name:
        critical=[{"millet"},{"flake","flakes"}]
    elif "banana fibre" in low_name or "banana fiber" in low_name:
        critical=[{"banana"},{"fibre","fiber"}]
    elif "wooden idol" in low_name or "लकड़ी की मूर्ति" in name:
        critical=[{"wood","wooden"},{"idol","statue","figurine","sculpture"}]
    return not critical or all(title_tokens & group for group in critical)


def search_item(item):
    name=item["product_name"]
    query_name=english_seed(name)
    aliases=aliases_for(query_name,name,item.get("category_group",""))
    category=item.get("category_group","")
    category_hint=CATEGORY_HINTS.get(category,"actual product photograph plain background")
    expected=toks(query_name+" "+aliases)
    # Compound SKU names need at least two independent identity tokens.
    # Single-token staples retain a one-token threshold.
    # Hindi-only master names must still search via their mapped English seed.
    # Permit one exact identity-token overlap for those translated names; product-form,
    # material, source, OCR and critical-identity gates remain mandatory.
    has_ascii_name=bool(re.search(r"[A-Za-z0-9]",name))
    min_overlap=1 if not has_ascii_name or len(toks(query_name))<=2 else 2
    if not expected:
        # Last resort: retain literal name to allow Unicode-capable search engines to try it.
        query_name=name
        expected=toks(name)
        min_overlap=2 if len(expected)>=2 else 1
    query_specs=[
        f'"{query_name}" exact product photo unbranded no logo',
        f'"{query_name}" exact form close up plain white background no watermark',
        f'{query_name} {aliases} actual product-only photograph without company brand',
        f'{query_name} {category_hint} exact object photograph no logo',
        f'"{name}" product image actual object no label no logo',
        f'{query_name} {aliases} unbranded isolated product close-up photograph',
        f'"{query_name}" product photograph site:commons.wikimedia.org',
        f'{name} {category_hint} actual ingredient or object close-up photograph',
        f'{query_name} {category} raw material product form photograph',
        f'"{name}" वास्तविक उत्पाद फोटो बिना लोगो'
    ]
    queries=list(dict.fromkeys(q.strip() for q in query_specs if q.strip()))
    filter_rejects={}
    def reject(reason):
        filter_rejects[reason]=filter_rejects.get(reason,0)+1
    results=[]; seen=set(); provider_counts={"DDGS":0,"Bing":0,"Openverse":0,"Commons":0}; query_counts={"DDGS":0,"Bing":0,"Openverse":0,"Commons":0}; provider_errors={"DDGS":0,"Bing":0,"Openverse":0,"Commons":0}
    provider_error_samples={}
    strategy_v2=str(item.get("search_strategy_version","")).startswith("OPENVERSE-COMMONS-V2")
    # Hydrate an existing Neon remote-source candidate before spending another
    # discovery pass. The same source, product-form, material and identity gates
    # apply; it is still review-only and rights are never auto-cleared.
    preseed_checked=0
    for candidate in item.get("preseed_candidates",[]):
        image_url=str(candidate.get("image_url","")).strip()
        page_url=str(candidate.get("source_page_url","")).strip()
        title=str(candidate.get("title","")).strip()
        if not image_url or image_url in seen:
            reject("preseed_missing_or_duplicate_url"); continue
        seen.add(image_url); preseed_checked+=1
        if source_blocked(page_url,image_url):
            reject("preseed_source_blocked"); continue
        if NON_PRODUCT_SOURCE.search(title+" "+page_url) or BAD.search(title+" "+image_url):
            reject("preseed_non_product_or_bad_url"); continue
        if not has_material_evidence(item,title,page_url,image_url):
            reject("preseed_material_evidence_missing"); continue
        title_tokens=toks(title+" "+urlparse(image_url).path.replace("-"," "))
        overlap=len(expected & title_tokens)
        if overlap<min_overlap:
            reject("preseed_identity_overlap"); continue
        if not passes_product_form_gate(item,title,page_url):
            reject("preseed_product_form_gate"); continue
        if not passes_critical_identity_gate(name,title_tokens):
            reject("preseed_critical_identity_gate"); continue
        results.append({
            "image_url":image_url,"source_page_url":page_url or image_url,"title":title,
            "query":"Neon existing remote-candidate hydration","overlap":overlap,
            "license_name":candidate.get("license_name",""),
            "license_url":candidate.get("license_url",""),
            "artist":candidate.get("artist",""),
            "provider":"Neon preseed candidate"
        })
    # First resolve curated Commons source pages already stored in the canonical SKU master.
    # This avoids losing known licensed product-type references by repeating generic search.
    direct_url=str(item.get("source_page_url","") or "")
    if direct_url and "commons.wikimedia.org/wiki/File:" in direct_url:
        direct=commons_file_page_image(direct_url)
        print(f"[{item.get('product_id')}] curated Commons source "+("resolved: "+str(direct.get("title","")) if direct else "API resolve failed: "+direct_url))
        if direct:
            direct_title=str(direct.get("title",""))
            evidence_text=" ".join([direct_title,str(item.get("evidence_note",""))])
            title_tokens=toks(evidence_text+" "+urlparse(direct["image_url"]).path.replace("-"," "))
            overlap=len(expected & title_tokens)
            curated_reference=(item.get("visual_kind")=="CC_LICENSED_PRODUCT_TYPE_REFERENCE_REMOTE"
                and str(item.get("baseline_image_status","")).startswith("CC_LICENSED"))
            if ((overlap>=1 or curated_reference)
                and passes_product_form_gate(item,evidence_text,direct_url)
                and passes_critical_identity_gate(name,title_tokens)):
                results.append({
                    "image_url":direct["image_url"],"source_page_url":direct_url,
                    "title":direct_title,"query":"Manifest direct Wikimedia Commons source",
                    "overlap":overlap,"license_name":direct.get("license_name",""),
                    "license_url":direct.get("license_url",""),"artist":direct.get("artist",""),
                    "provider":"Wikimedia Commons manifest reference"
                })
                seen.add(direct["image_url"])
    for q in queries[:10]:
        query_counts["DDGS"]+=1
        found=[]
        for attempt in range(2):
            try:
                with DDGS(timeout=12) as ddgs:
                    found=list(ddgs.images(q,max_results=30))
                if found: break
            except Exception:
                provider_errors["DDGS"]+=1
                time.sleep(0.3*(attempt+1))
        provider_counts["DDGS"]+=len(found)
        if not found:
            continue
        for x in found:
            image_url=x.get("image") or x.get("thumbnail")
            page_url=x.get("url") or x.get("source")
            title=x.get("title") or ""
            if not image_url:
                reject("missing_image_url"); continue
            if image_url in seen:
                reject("duplicate_image_url"); continue
            seen.add(image_url)
            if source_blocked(page_url,image_url):
                reject("source_blocked"); continue
            if NON_PRODUCT_SOURCE.search(title+" "+page_url):
                reject("non_product_source"); continue
            if BAD.search(title+" "+image_url):
                reject("bad_image_url"); continue
            if not has_material_evidence(item,title,page_url,image_url):
                reject("material_evidence_missing"); continue
            title_tokens=toks(title+" "+urlparse(image_url).path.replace("-"," "))
            overlap=len(expected & title_tokens)
            if overlap<min_overlap:
                reject("identity_overlap"); continue
            if not passes_product_form_gate(item,title,page_url):
                reject("product_form_gate"); continue
            if not passes_critical_identity_gate(name,title_tokens):
                reject("critical_identity_gate"); continue
            results.append({"image_url":image_url,"source_page_url":page_url or image_url,"title":title,"query":q,"overlap":overlap,"provider":"DuckDuckGo Images"})
        if len(results)>=8:
            break
    # V2 strategy runs each provider even when DDGS already found candidates.
    # Per-provider caps preserve diversity while keeping the download set bounded.
    # Rights remain UNKNOWN for Bing results.
    if strategy_v2 or len(results)<8:
        bing_queries=list(dict.fromkeys([
            f'"{query_name}" {category_hint} exact product photograph',
            f'{query_name} {aliases} actual object close-up photograph'
        ]))
        for bq in bing_queries:
            query_counts["Bing"]+=1
            bing_found=bing_image_search(bq,limit=30)
            provider_counts["Bing"]+=len(bing_found)
            for x in bing_found:
                image_url=x.get("image_url"); page_url=x.get("source_page_url"); title=x.get("title","")
                if not image_url or image_url in seen: continue
                seen.add(image_url)
                if source_blocked(page_url,image_url): continue
                if NON_PRODUCT_SOURCE.search(title) or BAD.search(title+" "+image_url):
                    reject("non_product_or_bad_image_url"); continue
                if not has_material_evidence(item,title,page_url,image_url):
                    reject("material_evidence_missing"); continue
                title_tokens=toks(title+" "+urlparse(image_url).path.replace("-"," "))
                overlap=len(expected & title_tokens)
                if overlap<min_overlap:
                    reject("identity_overlap"); continue
                if not passes_product_form_gate(item,title,page_url):
                    reject("product_form_gate"); continue
                if not passes_critical_identity_gate(name,title_tokens):
                    reject("critical_identity_gate"); continue
                results.append({
                    "image_url":image_url,"source_page_url":page_url,"title":title,
                    "query":"Bing Images: "+bq,"overlap":overlap,
                    "license_name":"","license_url":"","artist":"","provider":"Bing Images"
                })
                if (sum(1 for r in results if r.get("provider")=="Bing Images")>=8 if strategy_v2 else len(results)>=8): break
            if (sum(1 for r in results if r.get("provider")=="Bing Images")>=8 if strategy_v2 else len(results)>=8): break
    # Free/open-license fallback 1: Openverse commercial-use photographs.
    # License metadata is retained; no candidate is production-cleared automatically.
    if strategy_v2 or len(results)<8:
        # Retry alternate provider queries with category-specific terms. The
        # previous wave used the same three generic phrases for every product,
        # which returned zero Openverse/Commons matches for most SKUs.
        provider_terms={
            "produce":"raw ingredient harvest grain seed pulse fruit vegetable isolated photograph",
            "food":"plain prepared food ingredient bowl no packaging photograph",
            "gobar":"cow dung manure natural agricultural raw material texture product photograph",
            "gomutra":"cow urine agricultural bio input liquid raw material sample photograph",
            "panchagavya":"panchagavya natural ingredients herbs cow products raw materials photograph",
            "biogas":"organic compost bio slurry biofertilizer soil amendment raw material photograph",
            "craft":"handcrafted object bamboo wood terracotta textile folk craft product photograph",
            "textile":"handloom fabric woven textile unbranded material close up photograph",
            "spice":"single spice powder whole spice raw ingredient bowl photograph",
            "flour":"plain flour powder grain milling ingredient bowl close-up photograph",
            "pulse":"raw dried pulses beans lentils seeds in bowl isolated product photograph",
            "homecare":"unbranded household cleaning liquid clear liquid surface product photograph no bottle no label",
            "pantry":"raw pantry ingredient edible seed grain oil sugar spice product photograph",
            "service":"authentic destination landscape cultural activity rural experience photograph",
        }
        category_aliases={
            "crafts":"craft","handicrafts":"craft","textiles":"textile","spices":"spice",
            "grains":"produce","grain":"produce","flours":"flour","dairy":"food",
            "pulses":"pulse","pulse":"pulse","local-food":"food","homecare":"homecare",
            "pantry":"pantry","rural-enterprise":"pantry","services":"service",
            "produce":"produce","food":"food","gobar":"gobar","gomutra":"gomutra",
            "panchagavya":"panchagavya","biogas":"biogas"
        }
        category_key=category_aliases.get(str(category).strip().lower(),str(category).strip().lower())
        category_query=provider_terms.get(category_key,"plain unbranded physical product raw material close-up photograph")
        if strategy_v2:
            ov_queries=list(dict.fromkeys([
                f"{query_name} {aliases} {category_query}".strip()[:200],
                f"{query_name} {category_query}".strip()[:200],
                f"{name} {category_hint} {category_query}".strip()[:200]
            ]))
        else:
            ov_queries=list(dict.fromkeys([
                f"{query_name} {aliases} {category_query}".strip()[:200],
                f"{query_name} {category_query}".strip()[:200],
                f"{name} {category_hint} {category_query}".strip()[:200],
                f"{aliases} {category_query} unbranded close-up photograph".strip()[:200]
            ]))
        for ov_query in ov_queries:
            query_counts["Openverse"]+=1
            ov_found=openverse_image_search(ov_query,limit=15,diagnostics=provider_error_samples,broad=strategy_v2)
            provider_counts["Openverse"]+=len(ov_found)
            provider_errors["Openverse"]=len(provider_error_samples.get("Openverse",[]))
            for x in ov_found:
                image_url=x.get("image_url"); page_url=x.get("source_page_url"); title=x.get("title","")
                if not image_url or image_url in seen: continue
                seen.add(image_url)
                if strategy_v2 and not commercial_license_eligible(x.get("license_name","")):
                    reject("openverse_license_not_commercial_compatible"); continue
                if source_blocked(page_url,image_url): continue
                if NON_PRODUCT_SOURCE.search(title) or BAD.search(title+" "+image_url): continue
                evidence=title+" "+x.get("tags","")
                if not has_material_evidence(item,evidence,page_url,image_url):
                    reject("material_evidence_missing"); continue
                title_tokens=toks(evidence+" "+urlparse(image_url).path.replace("-"," "))
                overlap=len(expected & title_tokens)
                if overlap<min_overlap:
                    reject("identity_overlap"); continue
                if not passes_product_form_gate(item,title+" "+x.get("tags",""),page_url):
                    reject("product_form_gate"); continue
                if not passes_critical_identity_gate(name,title_tokens): continue
                results.append({
                    "image_url":image_url,"source_page_url":page_url,"title":title,
                    "query":"Openverse: "+ov_query,"overlap":overlap,"provider":"Openverse",
                    "license_name":x.get("license_name",""),
                    "license_url":x.get("license_url",""),
                    "artist":x.get("artist","")
                })
                if (sum(1 for r in results if r.get("provider")=="Openverse")>=8 if strategy_v2 else len(results)>=8): break
            if (sum(1 for r in results if r.get("provider")=="Openverse")>=8 if strategy_v2 else len(results)>=8): break
    # Free open-license repository fallback 2: Wikimedia Commons.
    # Rights metadata is retained, but all such assets remain UNKNOWN until rights review.
    if strategy_v2 or len(results)<8:
        if strategy_v2:
            commons_queries=list(dict.fromkeys([
                f"{query_name} {aliases} {category_query}".strip(),
                f"{query_name} {category_query}".strip(),
                f"{query_name} actual product photograph",
                f"{name} {category_hint} {category_query}".strip()
            ]))
        else:
            commons_queries=list(dict.fromkeys([
                f"{query_name} {category_query}".strip(),
                f"{query_name} {aliases} {category_query}".strip(),
                f"{name} {category_hint} {category_query}".strip(),
                f"{aliases} {category_query} material close-up photograph".strip(),
                f"{query_name} actual product photograph"
            ]))
        for cq in commons_queries:
            query_counts["Commons"]+=1
            commons_found=commons_image_search(cq,limit=30,diagnostics=provider_error_samples)
            provider_counts["Commons"]+=len(commons_found)
            provider_errors["Commons"]=len(provider_error_samples.get("Commons",[]))
            for x in commons_found:
                image_url=x.get("image_url"); page_url=x.get("source_page_url"); title=x.get("title","")
                if not image_url or image_url in seen: continue
                seen.add(image_url)
                if strategy_v2 and not commercial_license_eligible(x.get("license_name","")):
                    reject("commons_license_not_commercial_compatible"); continue
                if source_blocked(page_url,image_url): continue
                if NON_PRODUCT_SOURCE.search(title) or BAD.search(title+" "+image_url): continue
                if not has_material_evidence(item,title,page_url,image_url): continue
                title_tokens=toks(title+" "+urlparse(image_url).path.replace("-"," "))
                overlap=len(expected & title_tokens)
                if overlap<min_overlap or not passes_product_form_gate(item,title,page_url): continue
                if not passes_critical_identity_gate(name,title_tokens): continue
                results.append({
                    "image_url":image_url,"source_page_url":page_url,"title":title,
                    "query":"Wikimedia Commons: "+cq,"overlap":overlap,"provider":"Wikimedia Commons",
                    "license_name":x.get("license_name",""),
                    "license_url":x.get("license_url",""),
                    "artist":x.get("artist","")
                })
                if (sum(1 for r in results if r.get("provider")=="Wikimedia Commons")>=8 if strategy_v2 else len(results)>=8): break
            if (sum(1 for r in results if r.get("provider")=="Wikimedia Commons")>=8 if strategy_v2 else len(results)>=8): break
    # Skip exact sources previously rejected by manual product/brand QA.
    def source_key(value):
        parsed=urlparse(str(value or ""))
        return (parsed.netloc.lower()+parsed.path.rstrip("/")).strip()
    def title_key(value):
        return re.sub(r"\s+"," ",str(value or "").strip().casefold()).rstrip(" .")
    rejected_urls={source_key(x) for x in item.get("manual_rejected_source_urls",[]) if x}
    rejected_titles={title_key(x) for x in item.get("manual_rejected_source_titles",[]) if x}
    filtered=[]
    for candidate in results:
        candidate_text=str(candidate.get("title",""))+" "+str(candidate.get("source_page_url",""))
        if NON_PRODUCT_SOURCE_EXTRA.search(candidate_text) or KNOWN_BRAND_SOURCE.search(candidate_text):
            print(f"[{item.get('product_id')}] skipped non-product/brand/packaging source: {candidate.get('title','')}")
            continue
        if source_key(candidate.get("source_page_url","")) in rejected_urls or title_key(candidate.get("title","")) in rejected_titles:
            print(f"[{item.get('product_id')}] skipped previously rejected source: {candidate.get('title','')}")
            continue
        filtered.append(candidate)
    def source_score(candidate):
        provider=str(candidate.get("provider","")).lower()
        score=1000 if "manifest reference" in provider else 130 if "preseed" in provider else 100 if "openverse" in provider else 90 if "wikimedia" in provider else 60 if "bing" in provider else 40
        score+=int(candidate.get("overlap",0))*3
        if candidate.get("license_name"): score+=20
        url=str(candidate.get("source_page_url","")).lower()
        if any(x in url for x in ("/product/","/products/","/proddetail/")): score+=10
        if any(x in url for x in ("/blog/","/article/","/forum/","linkedin.com","skyscrapercity.com")): score-=200
        return score
    filtered.sort(key=source_score,reverse=True)
    item["_search_diagnostics"]={"provider_raw_results":provider_counts,"query_attempts":query_counts,"provider_errors":provider_errors,"provider_error_samples":provider_error_samples,"strategy_version":item.get("search_strategy_version","V7-LEGACY"),"filter_rejects":filter_rejects,"preseed_candidates_checked":preseed_checked,"prefilter_candidates":len(results),"post_source_filter_candidates":len(filtered)}
    print(f"[{item.get('product_id')}] search diagnostics: {json.dumps(item['_search_diagnostics'],ensure_ascii=False)}",flush=True)
    return item,filtered[:8]

def process(payload):
    item, candidates=payload
    sku=item["product_id"]; tried=0; download_rejections={}; rejection_samples=[]
    def reject_download(reason,cand=None,details=None):
        download_rejections[reason]=download_rejections.get(reason,0)+1
        if cand is not None and len(rejection_samples)<12:
            sample={"reason":reason,"source_title":str(cand.get("title",""))[:240],
                    "source_page_url":str(cand.get("source_page_url",""))[:500],
                    "source_image_url":str(cand.get("image_url",""))[:500],
                    "provider":str(cand.get("provider",""))[:80]}
            if details: sample.update(details)
            rejection_samples.append(sample)
    for cand in candidates:
        tried+=1
        try:
            headers={"User-Agent":"Mozilla/5.0 (compatible; GramSetuImageBot/1.0)",
                     "Accept":"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"}
            if cand.get("source_page_url"):
                headers["Referer"]=requests.utils.requote_uri(str(cand["source_page_url"]))
            r=requests.get(cand["image_url"],headers=headers,timeout=(12,30))
            r.raise_for_status()
            raw=r.content
            content_type=str(r.headers.get("Content-Type","")).lower()
            if content_type and not (content_type.startswith("image/") or "octet-stream" in content_type):
                reject_download("non_image_response",cand,{"content_type":content_type,"http_status":r.status_code}); continue
            if not raw or len(raw)>15*1024*1024:
                reject_download("empty_or_oversized",cand,{"content_type":content_type,"byte_size":len(raw)}); continue
            sha=hashlib.sha256(raw).hexdigest()
            im=Image.open(io.BytesIO(raw)); im.load()
            if im.width<400 or im.height<400:
                reject_download("low_resolution",cand,{"width":im.width,"height":im.height}); continue
            im=ImageOps.exif_transpose(im).convert("RGB")
            ocr_evidence=ocr_tokens_with_conf(im)
            words=[x["text"] for x in ocr_evidence]
            # GramSetu policy: product-only photos; reject retail/label/packaging markers even when the package is unbranded.
            packaging_markers={"mrp","fssai","batch","expiry","mfg","manufactured","packed","packaging","pouch","packet","sachet","carton","bottle","jar","box","bag","container","label","gift","retail","barcode","ingredients","customer","website","contact","address","weight","before","patanjali","krishna","wow","nandi","bodhishop","pakronics","greenstem","swadeshimandir"}
            packaging_words=[w for w in words if w.lower().strip(".,:;()[]{}") in packaging_markers]
            if packaging_words:
                reject_download("packaging_marker",cand,{"ocr_words":words[:40],"ocr_tokens":ocr_evidence[:40],"packaging_markers":packaging_words[:20]}); continue
            # Reject legible brand-like text,
            # not generic product descriptors or quantity/ingredient information.
            generic_ocr=set("""gramsetu product products organic natural pure fresh premium milk paneer cheese curd yogurt yoghurt butter ghee flour wheat rice atta dal pulse lentil chana gram maize corn millet spice spices turmeric ginger garlic onion mustard oil salt sugar jaggery gur honey pickle chutney juice squash water phenyl cleaner cleaning liquid powder soap detergent dishwash floor cow dung gobar gomay gomutra panchagavya diya lamp candle holder stand tray basket handmade india net wt weight kg g gm gram grams ml millilitre milliliter litre liter ltr l pcs piece pieces pack packet pouch jar bottle carton container bag box sachet quantity volume count servings serving size per pack ingredients ingredient nutrition facts nutrition carbohydrate protein fat fibre fiber calories sodium sugar added preservative preservatives artificial colour color flavour flavor contains may contain allergen allergens gluten free vegan vegetarian nonveg veg whole ground crushed dried dehydrated sliced flakes granules seed seeds grain grains pulses beans chickpea lentil urad moong masoor toor arhar chana rajma peanut groundnut sesame til coconut almond cashew walnut raisin dates cardamom elaichi clove laung cinnamon dalchini cumin jeera coriander dhania pepper kali mirch fennel saunf fenugreek methi ajwain carom asafoetida hing chilli chili red green black white mustard rai sunflower safflower soybean sesame castor coconut refined unrefined filtered cold pressed edible cooking refined oil desi cow buffalo goat handmade artisan traditional village made in madhya pradesh mp fssai agmark isi iso mfg manufactured packed packer marketer batch lot expiry use before best before net wt net weight mrp mrp rs rupees customer care contact toll free address phone email website""".split())
            brand_like=[x for x in words if x.lower() not in generic_ocr and not re.fullmatch(r"[0-9]+([.,][0-9]+)?",x)]
            if brand_like:
                reject_download("brand_or_non_generic_ocr_text",cand,{"ocr_words":words[:40],"ocr_tokens":ocr_evidence[:40],"brand_like_tokens":brand_like[:20],"width":im.width,"height":im.height}); continue
            # Only simple product shots: avoid extreme panoramas and tiny thumbnails.
            ratio=im.width/max(1,im.height)
            if ratio>2.2 or ratio<0.42:
                reject_download("aspect_ratio"); continue
            im.thumbnail((1600,1600),Image.Resampling.LANCZOS)
            b=io.BytesIO(); im.save(b,"WEBP",quality=88,method=6)
            webp=b.getvalue(); wsha=hashlib.sha256(webp).hexdigest()
            target=IMG/f"{sku}.webp"
            return {"product_id":sku,"product_name":item["product_name"],"category_group":item["category_group"],"image_path":str(target),"image_bytes":webp,"source_page_url":cand["source_page_url"],"source_image_url":cand["image_url"],"source_title":cand["title"],"source_sha256":sha,"webp_sha256":wsha,"width":im.width,"height":im.height,"ocr_text":words,"candidates_checked":tried,"search_diagnostics":item.get("_search_diagnostics",{}),"download_rejections":download_rejections,"license_name":cand.get("license_name",""),"license_url":cand.get("license_url",""),"artist":cand.get("artist",""),"review_status":"UNVERIFIED_CANDIDATE_ONLY","human_approved":False,"production_eligible":False}
        except Exception as exc:
            # Missing Tesseract is an infrastructure limitation, not a worker crash.
            # Fail closed: never accept an image without the mandatory OCR/brand screen.
            details={"exception_type":type(exc).__name__,"exception":str(exc)[:240]}
            if type(exc).__name__ == "TesseractNotFoundError" or "tesseract is not installed" in str(exc).lower():
                reject_download("ocr_unavailable",cand,details)
                break
            if "Tesseract" in type(exc).__name__ or "timeout" in str(exc).lower():
                reject_download("ocr_or_download_timeout",cand,details)
            else:
                reject_download("download_or_decode_error",cand,details)
            continue
    return {"product_id":sku,"product_name":item["product_name"],"category_group":item["category_group"],"result":"NO_CLEAN_MATCH","candidates_checked":tried,"search_diagnostics":item.get("_search_diagnostics",{}),"download_rejections":download_rejections,"download_rejection_samples":rejection_samples}
items=manifest["items"]
with concurrent.futures.ThreadPoolExecutor(max_workers=int(os.environ.get("GRAMSETU_SEARCH_WORKERS","8"))) as ex:
    search_payload=list(ex.map(search_item,items))
accepted=[]; failures=[]; seen=set()
with concurrent.futures.ThreadPoolExecutor(max_workers=int(os.environ.get("GRAMSETU_DOWNLOAD_WORKERS","12"))) as ex:
    for result in ex.map(process,search_payload):
        if "image_bytes" not in result:
            failures.append(result); continue
        if result["source_sha256"] in seen or result["webp_sha256"] in seen:
            failures.append({"product_id":result["product_id"],"result":"DUPLICATE_BINARY"}); continue
        seen.add(result["source_sha256"]); seen.add(result["webp_sha256"])
        target=Path(result.pop("image_path")); data=result.pop("image_bytes")
        target.write_bytes(data); result["image_path"]=str(target)
        result["public_image_url"]="./"+os.environ.get("GRAMSETU_OUTPUT_DIR", "fast-image-wave-001")+"/images/"+target.name
        result["published"]=True
        accepted.append(result)
# Build directly served HTML gallery with one clean image per successful SKU.
cards=[]
for x in accepted:
    cards.append(f'<article><img loading="lazy" src="{html.escape(x["public_image_url"])}" alt="{html.escape(x["product_name"])}"><div><b>{html.escape(x["product_id"])}</b><p>{html.escape(x["product_name"])}</p><small>{x["width"]}×{x["height"]} px · OCR clear · UNVERIFIED CANDIDATE · visual QA required</small><p><a href="{html.escape(x["source_page_url"],quote=True)}" target="_blank" rel="noopener">Source</a></p></div></article>')
page='<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu Fast Image Wave 001</title><style>body{font-family:system-ui;margin:0;background:#f3f6f5;color:#19333b}header{background:#153747;color:#fff;padding:24px}main{max-width:1200px;margin:auto;padding:20px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}article{background:white;border:1px solid #dce5e3;border-radius:12px;overflow:hidden}img{width:100%;height:210px;object-fit:contain;background:#fff}article div{padding:12px}p{margin:6px 0}small{color:#61737a}</style><header><h1>GramSetu · '+BATCH+'</h1><p>100 live pending SKU · OCR-screened candidate images · human visual QA pending</p><b>'+str(len(accepted))+' candidate images · '+str(len(failures))+' pending/skip</b></header><main><div class="grid">'+''.join(cards)+'</div></main></html>'
(OUT/"index.html").write_text(page,encoding="utf-8")
report={"batch":BATCH,"requested_skus":len(items),"candidate_images":len(accepted),"human_approved":0,"production_eligible":0,"skus_without_clean_match":len(failures),"policy":manifest["policy"],"published":accepted,"pending":failures}
(OUT/"results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
# A compact contact sheet for quick operational verification.
tiles=[]
for x in accepted:
    im=Image.open(x["image_path"]); im.thumbnail((180,150))
    tile=Image.new("RGB",(220,190),"white"); tile.paste(im,((220-im.width)//2,4))
    ImageDraw.Draw(tile).text((5,160),x["product_id"],fill="black"); tiles.append(tile)
if tiles:
    cols=5; sheet=Image.new("RGB",(cols*220,((len(tiles)+cols-1)//cols)*190),(235,240,238))
    for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*220,(i//cols)*190))
    sheet.save(OUT/"contact-sheet.jpg",quality=88)
print(json.dumps({"batch":BATCH,"requested":len(items),"published":len(accepted),"pending":len(failures)}))
