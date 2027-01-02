const DISCLAIMER = "परीक्षण / वैध प्राधिकरण नहीं";
const ROLES = {
  BUYER: "खरीदार",
  SELLER: "विक्रेता",
  FRANCHISE: "शहर फ़्रेंचाइज़",
  DISTRIBUTOR: "वितरक"
};
const STATUSES = {
  ISSUED: "परीक्षण कार्ड जारी",
  DRAFT: "मसौदा",
  ACCEPTED: "परीक्षण शर्तें स्वीकार की गईं",
  SUBMITTED: "आवेदन प्राप्त",
  UNDER_REVIEW: "समीक्षा जारी",
  NEEDS_INFORMATION: "अतिरिक्त जानकारी चाहिए",
  APPROVED_IN_PRINCIPLE: "प्रारंभिक समीक्षा पूरी",
  REJECTED: "आवेदन अस्वीकृत"
};
const APPLICATION_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION", "APPROVED_IN_PRINCIPLE", "REJECTED"];
const DOCUMENTS = new Map([
  ["BUYER:REGISTRATION_CARD", { title: "खरीदार का पंजीकरण कार्ड", statuses: ["ISSUED"] }],
  ["BUYER:TERMS_COPY", { title: "खरीदार की स्वीकार की गई शर्तें", statuses: ["ACCEPTED"] }],
  ["SELLER:REGISTRATION_CARD", { title: "विक्रेता ग्रामसेतु कार्ड", statuses: ["DRAFT", "ISSUED"] }],
  ["SELLER:SELLER_AGREEMENT", { title: "विक्रेता समझौता", statuses: ["DRAFT", "ACCEPTED"] }],
  ["FRANCHISE:APPLICATION_ACKNOWLEDGMENT", { title: "शहर फ़्रेंचाइज़ आवेदन की पावती", statuses: APPLICATION_STATUSES }],
  ["DISTRIBUTOR:APPLICATION_ACKNOWLEDGMENT", { title: "वितरक आवेदन की पावती", statuses: APPLICATION_STATUSES }]
]);
const formatDate = new Intl.DateTimeFormat("hi-IN", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Kolkata"
});
const PRINT_STYLE = `
  @page { margin: 15mm; }
  body { font: 12pt/1.5 Arial, sans-serif; color: #152820; overflow-wrap: anywhere; }
  h4 { font-size: 18pt; margin: 0 0 8pt; }
  strong { display: block; font-size: 16pt; border: 2px solid; padding: 6pt; }
  dl { break-inside: avoid; }
  dt { font-weight: bold; }
  dd { margin: 0 0 4pt; }
  .gs-p0-document-text { white-space: pre-wrap; }
`;

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function readDate(value) {
  if (typeof value !== "string" || !/(Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function resolveDocument(viewer, record) {
  if (!hasText(viewer?.id) || !Object.hasOwn(ROLES, viewer.role) ||
      record?.synthetic !== true || record.ownerId !== viewer.id || record.role !== viewer.role ||
      !hasText(record.kind) || !hasText(record.id) || !hasText(record.version)) return null;

  const definition = DOCUMENTS.get(`${record.role}:${record.kind}`);
  const issuedAt = readDate(record.issuedAt);
  const acceptedAt = record.status === "ACCEPTED" ? readDate(record.acceptedAt) : null;
  if (!definition?.statuses.includes(record.status) || !issuedAt ||
      (record.status === "ACCEPTED" && !acceptedAt) ||
      (record.kind === "TERMS_COPY" && !hasText(record.text))) return null;

  const fields = [
    ["दस्तावेज़ ID", record.id],
    ["भूमिका", ROLES[record.role]],
    ["रिकॉर्ड की तारीख (भारत)", formatDate.format(issuedAt)],
    ["रिकॉर्ड का संस्करण", record.version],
    ["स्थिति", STATUSES[record.status]]
  ];
  if (acceptedAt) fields.push(["स्वीकृति की तारीख (भारत)", formatDate.format(acceptedAt)]);
  return {
    title: definition.title,
    fields,
    text: ["TERMS_COPY", "SELLER_AGREEMENT"].includes(record.kind) && hasText(record.text) ? record.text : ""
  };
}

function buildDocument(doc, { title, fields, text }) {
  const sheet = doc.createElement("article");
  const heading = doc.createElement("h4");
  heading.textContent = title;
  const disclaimer = doc.createElement("strong");
  disclaimer.textContent = DISCLAIMER;
  disclaimer.style.fontSize = "1.125em";
  const details = doc.createElement("dl");
  for (const [label, value] of fields) {
    const term = doc.createElement("dt");
    const description = doc.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    details.append(term, description);
  }
  sheet.append(heading, disclaimer, details);
  if (text) {
    const content = doc.createElement("div");
    content.className = "gs-p0-document-text";
    content.style.whiteSpace = "pre-wrap";
    content.style.overflowWrap = "anywhere";
    content.textContent = text;
    sheet.append(content);
  }
  return sheet;
}

function printDocument(card, sheet, title, button, status) {
  if (!button.isConnected) return;
  const doc = card.ownerDocument;
  const isolated = doc.implementation.createHTMLDocument(title);
  isolated.documentElement.lang = "hi";
  const style = isolated.createElement("style");
  style.textContent = PRINT_STYLE;
  isolated.head.append(style);
  isolated.body.append(isolated.importNode(sheet, true));

  const frame = doc.createElement("iframe");
  frame.title = title;
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;inset:0 auto auto 0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  frame.srcdoc = "<!doctype html>" + isolated.documentElement.outerHTML;
  button.disabled = true;
  status.textContent = "";
  const cleanUp = () => {
    frame.remove();
    button.disabled = false;
  };
  frame.addEventListener("load", () => {
    if (!frame.isConnected) return;
    try {
      const printWindow = frame.contentWindow;
      printWindow.addEventListener("afterprint", cleanUp, { once: true });
      printWindow.print();
    } catch {
      cleanUp();
      status.textContent = "प्रिंट उपलब्ध नहीं है। दस्तावेज़ यहाँ पढ़ सकते हैं।";
    }
  }, { once: true });
  card.append(frame);
}

/** Render only authorized synthetic metadata already loaded by the caller. */
export function mountP0TestDocuments(host, { viewer, records } = {}) {
  const doc = host.ownerDocument;
  const heading = doc.createElement("h3");
  heading.textContent = "परीक्षण दस्तावेज़";
  host.replaceChildren(heading);
  const documents = Array.isArray(records) ? records.map(record => resolveDocument(viewer, record)).filter(Boolean) : [];
  if (!documents.length) {
    const empty = doc.createElement("p");
    empty.setAttribute("role", "status");
    empty.textContent = "इस खाते के लिए कोई परीक्षण दस्तावेज़ उपलब्ध नहीं है।";
    host.append(empty);
    return;
  }
  for (const record of documents) {
    const card = doc.createElement("section");
    card.className = "gs-card";
    card.style.overflowWrap = "anywhere";
    const sheet = buildDocument(doc, record);
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "gs-action";
    button.textContent = `${record.title} प्रिंट करें`;
    const status = doc.createElement("p");
    status.setAttribute("role", "status");
    button.addEventListener("click", () => printDocument(card, sheet, record.title, button, status));
    card.append(sheet, button, status);
    host.append(card);
  }
}
