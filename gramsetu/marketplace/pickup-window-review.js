const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"
});

export function formatPickupWindow(opens,closes) {
  const start = new Date(opens);
  const end = new Date(closes);
  if (!(start < end)) throw new Error("Invalid pickup window");
  return time.formatRange(start,end);
}

export function mountPickupWindowReview(card,{orderId,total,rpc,listRpc,replaceRpc,run,refresh}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "gs-action";
  button.textContent = "सामान लेने का समय बदलें";
  const review = document.createElement("div");
  const params = {p_order_id: orderId};

  button.addEventListener("click", () => run(async () => {
    const options = await rpc(listRpc,params);
    if (!card.isConnected) return "";
    if (!Array.isArray(options) || options.length > 20) throw new Error("Invalid pickup options");
    review.replaceChildren();
    if (!options.length) return "अभी दूसरा समय उपलब्ध नहीं है। मौजूदा बुकिंग बनी हुई है।";

    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = "नया समय चुनें ";
    const select = document.createElement("select");
    select.required = true;
    select.add(new Option("समय चुनें",""));
    const previous = document.createElement("p");
    previous.textContent = "मौजूदा समय " + formatPickupWindow(options[0].current_opens_at, options[0].current_closes_at);
    const terms = document.createElement("p");
    terms.setAttribute("aria-live", "polite");
    const requests = new Map();
    options.forEach((option,index) => {
      if (!uuid.test(option.slot_id) || !uuid.test(option.current_slot_id) ||
          option.currency !== "INR" || !Number.isFinite(option.pickup_fee) ||
          option.pickup_fee < 0 || option.total !== total) {
        throw new Error("Invalid pickup terms");
      }
      select.add(new Option(formatPickupWindow(option.opens_at,option.closes_at),String(index)));
    });
    select.addEventListener("change", () => {
      const option = options[select.value];
      terms.textContent = option ? `इसी केंद्र पर लेने का शुल्क ${money.format(option.pickup_fee)}। कुल रकम ${money.format(option.total)}।` : "";
    });
    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.className = "gs-action primary";
    confirm.textContent = "नए समय की पुष्टि करें";
    label.append(select);
    form.append(previous,label,terms,confirm);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const option = options[select.value];
      if (!option) return;
      if (!requests.has(option.slot_id)) requests.set(option.slot_id,crypto.randomUUID());
      run(async () => {
        const slot = await rpc(replaceRpc,{
          ...params,p_request_id: requests.get(option.slot_id),p_reviewed_option: option
        });
        if (!card.isConnected) return "";
        if (slot !== option.slot_id) throw new Error("Invalid pickup confirmation");
        await refresh();
        return "बुकिंग की मौजूदा स्थिति दिखाई गई।";
      }, "बदलाव की पुष्टि नहीं मिली। मौजूदा समय देखने के लिए ऑर्डर फिर खोलें।");
    });
    review.append(form);
    select.focus();
    return "";
  }));
  card.append(button,review);
}

