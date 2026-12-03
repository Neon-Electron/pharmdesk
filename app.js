"use strict";

const icons = {
  cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pill: '<path d="M8 5a6 6 0 0 1 9 8l-5 6a6 6 0 0 1-9-8zM6 8l9 8"/>',
  receipt: '<path d="M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1zM9 9h6m-6 4h6m-6 4h3"/>',
  truck: '<path d="M3 5h12v12H3zM15 9h3l3 4v4h-6"/><circle cx="7" cy="18" r="2" fill="currentColor" stroke="none"/><circle cx="18" cy="18" r="2" fill="currentColor" stroke="none"/>',
  store: '<path d="M3 9l2-5h14l2 5M4 12v8h16v-8M3 9v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V9zM10 20v-5h4v5"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  rupee: '<path d="M6 5h12M6 9h12M9 5a4 4 0 0 1 0 8H6l9 6"/>',
  alert: '<path d="M10.3 4.4a2 2 0 0 1 3.4 0l7.6 13a2 2 0 0 1-1.7 3H4.4a2 2 0 0 1-1.7-3zM12 9v4m0 4h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};

const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
document.querySelectorAll("[data-icon]").forEach((node) => {
  node.innerHTML = icon(node.dataset.icon);
});

const content = document.querySelector("#content");
const dialog = document.querySelector("#dialog");
const toast = document.querySelector("#toast");
const pages = { overview: "Overview", inventory: "Inventory", sales: "Sales", suppliers: "Suppliers" };
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const number = new Intl.NumberFormat("en-IN");
const dateParser = (value) => new Date(value + "T00:00:00");
const dayLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const dateLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
const headerDate = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

let data;
let demoData;
let loadError = "";
let page = "overview";
let period = 7;
let toastTimer;
let inventoryFilter = "all";
let inventoryQuery = "";
let salesQuery = "";

function escape(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

const money = (value) => currency.format(Number(value));
const count = (value) => number.format(Number(value));
const isoDate = (value) => value.slice(0, 10);
const invoice = (id) => `INV-${String(id).padStart(4, "0")}`;
const badge = (text, tone = "") => `<span class="badge ${tone}">${escape(text)}</span>`;
const tile = (symbol, tone = "") => `<span class="tile ${tone}">${icon(symbol)}</span>`;
const button = (label, action, symbol, primary = false) =>
  `<button type="button" class="btn${primary ? " primary" : ""}" data-action="${action}">${symbol ? icon(symbol) : ""}${label}</button>`;

async function request(url) {
  if (!demoData) {
    const response = await fetch("./demo.json");
    if (!response.ok) throw new Error("The sample data could not be loaded.");
    demoData = await response.json();
  }
  if (!Object.hasOwn(demoData, url)) throw new Error("This record is unavailable in the demo.");
  return demoData[url];
}

async function refresh() {
  try {
    data = await request("/api/dashboard");
    loadError = "";
  } catch (error) {
    data = undefined;
    loadError = error.message;
  }
  render();
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function heading(title, description, action = "") {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function metric(label, value, detail, symbol, tone) {
  return `<article class="metric"><div class="metric-top">${tile(symbol, tone)}${label}</div>
    <strong class="metric-value">${value}</strong><small>${detail}</small></article>`;
}

function stockStatus(medicine) {
  const stock = Number(medicine.stock);
  if (stock === 0) return ["Out of stock", "rose"];
  if (stock <= medicine.reorder_level) return ["Low stock", "amber"];
  return ["In stock", "green"];
}

function chart() {
  const daily = new Map(data.daily.map((entry) => [entry.day, Number(entry.total)]));
  const series = Array.from({ length: period }, (_, i) => {
    const day = dateParser(data.today);
    day.setDate(day.getDate() - period + i + 1);
    const localDate = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    return { day, total: daily.get(localDate) || 0 };
  });
  const peak = Math.max(100, ...series.map(({ total }) => total));
  const step = 10 ** Math.floor(Math.log10(peak / 3));
  const maximum = Math.ceil(peak / (3 * step)) * 3 * step;
  const total = series.reduce((sum, entry) => sum + entry.total, 0);
  const scale = [maximum, maximum * 2 / 3, maximum / 3, 0];
  return `<div class="chart-caption"><strong>${money(total)}</strong><span id="chart-detail" aria-live="polite">total sales over ${period} days</span></div>
    <div class="chart-body">
      <div class="chart-scale" aria-hidden="true">${scale.map((amount) => `<span>₹${count(amount)}</span>`).join("")}</div>
      <div class="chart-series">
        <div class="chart-bars" style="--bar-size:${period === 7 ? 13 : 3}%">
          <div class="chart-lines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
          ${series.map(({ day, total: amount }, i) => {
            const label = `${dayLabel.format(day)} · ${money(amount)}`;
            return `<button type="button" class="chart-bar${i === series.length - 1 ? " current" : ""}" style="height:${Math.max(3, (amount / maximum) * 126 + 3)}px" aria-label="${escape(label)}" aria-pressed="false" data-action="chart-day" data-tip="${escape(label)}"></button>`;
          }).join("")}
        </div>
        <div class="chart-labels" aria-hidden="true">${series.filter((_, i) => period === 7 || i % 5 === 0 || i === 29)
          .map(({ day }) => `<span>${dayLabel.format(day)}</span>`).join("")}</div>
      </div>
    </div>`;
}

function overview() {
  const low = data.inventory.filter((m) => Number(m.stock) <= m.reorder_level);
  const today = data.daily.find((day) => day.day === data.today);
  const alerts = [
    ...data.alerts.filter((b) => b.expires_on < data.today).map(expiryAlert),
    ...low.sort((a, b) => Number(a.stock) - Number(b.stock)).map((m) => ({
      id: m.id, name: m.name, detail: `${count(m.stock)} available · Reorder at ${count(m.reorder_level)}`,
      status: stockStatus(m)[0], tone: stockStatus(m)[1], symbol: "alert",
    })),
    ...data.alerts.filter((b) => b.expires_on >= data.today).map(expiryAlert),
  ];
  const expiring = data.alerts.filter((b) => b.expires_on >= data.today).length;
  return heading("Pharmacy overview", "Track stock, sales, and batches that need attention.") +
    `<section class="metrics" aria-label="Pharmacy metrics">
      ${metric("Total medicines", count(data.inventory.length), "Products in your catalog", "pill", "")}
      ${metric("Sales today", money(today?.total ?? 0), `${count(today?.transactions ?? 0)} transactions today`, "rupee", "green")}
      ${metric("Low stock", count(low.length), "At or below reorder level", "alert", "amber")}
      ${metric("Expiring batches", count(expiring), "Due in the next 30 days", "clock", "rose")}
    </section>
    <div class="overview-grid">
      <section class="panel"><div class="section-heading"><div><h2>Sales activity</h2><p>Revenue by day</p></div>
        <select id="period" aria-label="Sales period"><option value="7"${period === 7 ? " selected" : ""}>Last 7 days</option>
        <option value="30"${period === 30 ? " selected" : ""}>Last 30 days</option></select></div>
        <div class="chart" id="chart">${chart()}</div>
      </section>
      <section class="panel"><div class="section-heading"><div><h2>Stock alerts</h2><p>Reorders and batch expiries</p></div>
        <a class="text-button" href="#inventory">View inventory</a></div>
        <div class="alert-list">${alerts.slice(0, 4).map((item) => `<button type="button" class="alert-row" data-action="medicine" data-id="${item.id}">
          ${tile(item.symbol, item.tone)}<span class="row-text"><span class="row-main">${escape(item.name)}</span><span class="row-sub">${escape(item.detail)}</span></span>
          ${badge(item.status, item.tone)}</button>`).join("") || '<p class="empty">No stock alerts.</p>'}</div>
      </section>
    </div>
    <section class="panel"><div class="section-heading"><div><h2>Recent sales</h2><p>Latest transactions across the pharmacy</p></div>
      <a class="text-button" href="#sales">View sales</a></div>${salesTable(data.sales.slice(0, 5))}</section>`;
}

function expiryAlert(batch) {
  const expired = batch.expires_on < data.today;
  return {
    id: batch.medicine_id,
    name: batch.name,
    detail: `Lot ${batch.lot} · ${dayLabel.format(dateParser(batch.expires_on))}`,
    status: expired ? "Expired" : "Expiring soon",
    tone: "rose",
    symbol: "clock",
  };
}

function table(headers, body, empty) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((header) =>
    `<th scope="col"${header.startsWith("#") ? ' class="num"' : ""}>${header.replace(/^#/, "")}</th>`).join("")}</tr></thead>
    <tbody>${body || `<tr><td colspan="${headers.length}" class="empty">${empty}</td></tr>`}</tbody></table></div>`;
}

function salesTable(list) {
  return table(["Invoice", "Customer", "Date", "Payment", "#Total", "Receipt"], list.map((s) =>
    `<tr><td><strong>${invoice(s.id)}</strong></td><td>${escape(s.customer)}</td>
      <td>${dateLabel.format(dateParser(isoDate(s.sold_at)))}</td><td>${badge(s.payment)}</td>
      <td class="num"><strong>${money(s.total)}</strong></td><td>
      <button type="button" class="text-button" aria-label="View receipt ${invoice(s.id)}" data-action="receipt" data-id="${s.id}">View</button></td></tr>`).join(""), "No sales found.");
}

function inventoryResults() {
  const term = inventoryQuery.trim().toLowerCase();
  const expiryIds = new Set(data.alerts.map((b) => b.medicine_id));
  const list = data.inventory.filter((m) => {
    const matches = `${m.name} ${m.sku} ${m.category} ${m.strength}`.toLowerCase().includes(term);
    if (inventoryFilter === "low") return matches && Number(m.stock) <= m.reorder_level;
    if (inventoryFilter === "expiry") return matches && expiryIds.has(m.id);
    return matches;
  });
  return table(["Medicine", "Category", "#Price", "#Available", "Next expiry", "Status", "Details"], list.map((m) =>
    `<tr><td><span class="row-main">${escape(m.name)}${m.strength ? " · " + escape(m.strength) : ""}</span><span class="row-sub">${escape(m.sku)}</span></td>
      <td>${escape(m.category)}</td><td class="num">${money(m.price)}</td><td class="num">${count(m.stock)}</td>
      <td>${m.next_expiry ? dateLabel.format(dateParser(m.next_expiry)) : "—"}</td>
      <td>${badge(...stockStatus(m))}</td><td><button type="button" class="text-button" aria-label="View batches for ${escape(m.name)}" data-action="medicine" data-id="${m.id}">View</button></td></tr>`).join(""), "No medicines found.") +
    `<p class="list-count">${count(list.length)} of ${count(data.inventory.length)} medicines</p>`;
}

function search(id, label, value) {
  return `<label class="search">${icon("search")}<input type="search" id="${id}" value="${escape(value)}" aria-label="${label}" placeholder="${label}"></label>`;
}

function inventory() {
  const filters = [["all", "All stock"], ["low", "Low and out of stock"], ["expiry", "Expiry alerts"]];
  return heading("Medicine inventory", "Browse the sample catalog, supplier batches, and available stock.") +
    `<section class="panel"><div class="table-tools">${search("inventory-query", "Search medicine, SKU, or category", inventoryQuery)}
    <select id="inventory-filter" aria-label="Stock filter">${filters.map(([value, label]) =>
      `<option value="${value}"${value === inventoryFilter ? " selected" : ""}>${label}</option>`).join("")}</select></div>
    <div id="results">${inventoryResults()}</div></section>`;
}

function salesResults() {
  const term = salesQuery.trim().toLowerCase();
  const list = data.sales.filter((sale) => `${invoice(sale.id)} ${sale.customer} ${sale.payment}`.toLowerCase().includes(term));
  return salesTable(list) + `<p class="list-count">${count(list.length)} of ${count(data.sales.length)} recent sales${data.sales.length === 200 ? " · Latest 200 shown" : ""}</p>`;
}

function sales() {
  return heading("Sales", "Browse sample transactions and look up receipts.") +
    `<section class="panel"><div class="table-tools">${search("sales-query", "Search invoice, customer, or payment", salesQuery)}</div>
    <div id="results">${salesResults()}</div></section>`;
}

function suppliers() {
  return heading("Suppliers", "Browse fictional supplier contacts and see which suppliers provide stock.") +
    `<section class="panel">${table(["Supplier", "Contact", "Email", "Phone", "#Medicines"], data.suppliers.map((s) =>
      `<tr><td><strong>${escape(s.name)}</strong></td><td>${escape(s.contact || "—")}</td><td>${escape(s.email || "—")}</td>
      <td>${escape(s.phone || "—")}</td><td class="num">${count(s.medicines)}</td></tr>`).join(""), "No suppliers yet.")}</section>`;
}

function render() {
  page = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : "overview";
  document.querySelector("#breadcrumb").textContent = pages[page];
  document.querySelectorAll("[data-page]").forEach((link) => {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const today = document.querySelector("#today");
  today.textContent = headerDate.format(data ? dateParser(data.today) : new Date());
  if (data) today.dateTime = data.today;
  content.setAttribute("aria-busy", String(!data && !loadError));
  if (data) {
    content.innerHTML = { overview, inventory, sales, suppliers }[page]();
  } else if (loadError) {
    content.innerHTML = heading("Pharmacy data unavailable", escape(loadError), button("Try again", "refresh", "", true));
  }
}

function showDialog(title, subheading, body) {
  dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">${escape(title)}</h2>
    ${subheading ? `<p>${escape(subheading)}</p>` : ""}</div><button type="button" class="icon-button" aria-label="Close" data-action="close">${icon("close")}</button></div>
    <div class="dialog-body">${body}</div>`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector("input, select, button").focus();
}

async function medicineDetails(id) {
  const { medicine: m, batches } = await request(`/api/medicines/${id}`);
  const rows = batches.map((b) => `<tr><td>${escape(b.lot)}</td><td>${escape(b.supplier)}</td>
    <td>${dateLabel.format(dateParser(b.expires_on))}</td><td class="num">${count(b.quantity)}</td>
    <td>${b.expires_on < data.today ? badge("Expired", "rose") : Number(b.quantity) === 0 ? badge("Depleted") : badge("Available", "green")}</td></tr>`).join("");
  showDialog(m.name, `[${m.sku}] ${m.strength || m.category} · ${money(m.price)} per unit · ${count(m.stock)} available`,
    table(["Lot", "Supplier", "Expiry", "#Units", "Status"], rows, "No batches recorded."));
}

async function showReceipt(id) {
  const { sale, items } = await request(`/api/sales/${id}`);
  const rows = items.map((item) => `<tr><td>${escape(item.medicine_label)}</td><td>${escape(item.lot)}</td>
    <td class="num">${count(item.quantity)}</td><td class="num">${money(item.unit_price)}</td>
    <td class="num">${money(Math.round(Number(item.unit_price) * 100) * item.quantity / 100)}</td></tr>`).join("");
  showDialog(invoice(sale.id), `${sale.customer} · ${dateLabel.format(dateParser(isoDate(sale.sold_at)))} · ${sale.payment}`,
    table(["Medicine", "Lot", "#Units", "#Unit price", "#Subtotal"], rows, "No sale items.") +
    `<p class="sale-total">Total ${money(sale.total)}</p>`);
}

content.addEventListener("input", (event) => {
  if (event.target.id === "inventory-query") {
    inventoryQuery = event.target.value;
    document.querySelector("#results").innerHTML = inventoryResults();
  }
  if (event.target.id === "sales-query") {
    salesQuery = event.target.value;
    document.querySelector("#results").innerHTML = salesResults();
  }
});

content.addEventListener("change", (event) => {
  if (event.target.id === "period") {
    period = Number(event.target.value);
    document.querySelector("#chart").innerHTML = chart();
  }
  if (event.target.id === "inventory-filter") {
    inventoryFilter = event.target.value;
    document.querySelector("#results").innerHTML = inventoryResults();
  }
});

document.addEventListener("click", async (event) => {
  const element = event.target.closest("button[data-action]");
  if (!element) return;
  const { action, id } = element.dataset;
  try {
    switch (action) {
      case "refresh": await refresh(); break;
      case "chart-day": {
        const pressed = element.getAttribute("aria-pressed") === "true";
        document.querySelector(".chart-bar[aria-pressed='true']")?.setAttribute("aria-pressed", "false");
        element.setAttribute("aria-pressed", String(!pressed));
        document.querySelector("#chart-detail").textContent = pressed ? `total sales over ${period} days` : element.dataset.tip;
        break;
      }
      case "close": dialog.close(); break;
      case "medicine": await medicineDetails(id); break;
      case "receipt": await showReceipt(id); break;
    }
  } catch (error) {
    notify(error.message);
  }
});

window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});
render();
refresh();
