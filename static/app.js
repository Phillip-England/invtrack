const state = {
  stores: [],
  vendors: [],
  invoices: [],
  selectedStoreId: null,
  visibleDate: new Date(),
  selectedDate: null,
};

const els = {
  storeForm: document.querySelector("#store-form"),
  storeName: document.querySelector("#store-name"),
  storeList: document.querySelector("#store-list"),
  vendorForm: document.querySelector("#vendor-form"),
  vendorName: document.querySelector("#vendor-name"),
  vendorColor: document.querySelector("#vendor-color"),
  vendorHex: document.querySelector("#vendor-hex"),
  vendorList: document.querySelector("#vendor-list"),
  selectedStoreLabel: document.querySelector("#selected-store-label"),
  monthLabel: document.querySelector("#month-label"),
  prevMonth: document.querySelector("#prev-month"),
  todayMonth: document.querySelector("#today-month"),
  nextMonth: document.querySelector("#next-month"),
  exportMonth: document.querySelector("#export-month"),
  emptyState: document.querySelector("#empty-state"),
  calendarWrap: document.querySelector("#calendar-wrap"),
  calendarGrid: document.querySelector("#calendar-grid"),
  legend: document.querySelector("#legend"),
  dayDialog: document.querySelector("#day-dialog"),
  dialogDate: document.querySelector("#dialog-date"),
  invoiceForm: document.querySelector("#invoice-form"),
  invoiceVendor: document.querySelector("#invoice-vendor"),
  dayInvoices: document.querySelector("#day-invoices"),
  toast: document.querySelector("#toast"),
};

const monthFormatter = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });

  if (!response.ok) {
    let message = "Request failed";
    try {
      const payload = await response.json();
      message = payload.error || message;
    } catch (_error) {
      message = response.statusText || message;
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

function currentStore() {
  return state.stores.find((store) => store.id === state.selectedStoreId) || null;
}

function yearMonth() {
  return {
    year: state.visibleDate.getFullYear(),
    month: state.visibleDate.getMonth() + 1,
  };
}

function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseIsoDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function daysForCalendar(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const start = new Date(year, monthIndex, 1 - first.getDay());
  const days = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    days.push(date);
  }
  return days;
}

function invoicesByDate() {
  return state.invoices.reduce((grouped, invoice) => {
    grouped[invoice.date] ||= [];
    grouped[invoice.date].push(invoice);
    return grouped;
  }, {});
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => els.toast.classList.remove("show"), 2600);
}

function renderStores() {
  els.storeList.replaceChildren();
  if (state.stores.length === 0) {
    const empty = document.createElement("p");
    empty.className = "eyebrow";
    empty.textContent = "No stores yet.";
    els.storeList.append(empty);
    return;
  }

  for (const store of state.stores) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `store-button${store.id === state.selectedStoreId ? " active" : ""}`;
    button.textContent = store.name;
    button.addEventListener("click", () => selectStore(store.id));
    els.storeList.append(button);
  }
}

function renderVendors() {
  els.vendorList.replaceChildren();
  els.invoiceVendor.replaceChildren();
  els.vendorForm.querySelector("button").disabled = !state.selectedStoreId;

  if (!state.selectedStoreId) {
    const empty = document.createElement("p");
    empty.className = "eyebrow";
    empty.textContent = "Select a store first.";
    els.vendorList.append(empty);
    return;
  }

  if (state.vendors.length === 0) {
    const empty = document.createElement("p");
    empty.className = "eyebrow";
    empty.textContent = "Add vendors to start marking invoices.";
    els.vendorList.append(empty);
  }

  for (const vendor of state.vendors) {
    const item = document.createElement("div");
    item.className = "vendor-item";
    item.innerHTML = `<span class="swatch"></span><span></span>`;
    item.querySelector(".swatch").style.background = vendor.color;
    item.querySelector("span:last-child").textContent = vendor.name;
    els.vendorList.append(item);

    const option = document.createElement("option");
    option.value = vendor.id;
    option.textContent = vendor.name;
    els.invoiceVendor.append(option);
  }
}

function renderCalendar() {
  const store = currentStore();
  els.emptyState.classList.toggle("hidden", Boolean(store));
  els.calendarWrap.classList.toggle("hidden", !store);
  els.exportMonth.disabled = !store;
  els.prevMonth.disabled = !store;
  els.nextMonth.disabled = !store;
  els.todayMonth.disabled = !store;

  if (!store) {
    els.selectedStoreLabel.textContent = "No store selected";
    els.monthLabel.textContent = "Calendar";
    return;
  }

  els.selectedStoreLabel.textContent = store.name;
  els.monthLabel.textContent = monthFormatter.format(state.visibleDate);

  const grouped = invoicesByDate();
  const todayIso = isoDate(new Date());
  const monthIndex = state.visibleDate.getMonth();
  const days = daysForCalendar(state.visibleDate.getFullYear(), monthIndex);
  els.calendarGrid.replaceChildren();

  for (const date of days) {
    const dateIso = isoDate(date);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-cell";
    if (date.getMonth() !== monthIndex) button.classList.add("outside-month");
    if (dateIso === todayIso) button.classList.add("today");
    button.dataset.date = dateIso;

    const number = document.createElement("div");
    number.className = "day-number";
    number.textContent = date.getDate();
    button.append(number);

    const dots = document.createElement("div");
    dots.className = "dot-row";
    for (const invoice of grouped[dateIso] || []) {
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.title = invoice.vendor_name;
      dot.style.background = invoice.vendor_color;
      dots.append(dot);
    }
    button.append(dots);
    button.addEventListener("click", () => openDayDialog(dateIso));
    els.calendarGrid.append(button);
  }

  renderLegend();
}

function renderLegend() {
  els.legend.replaceChildren();
  if (state.vendors.length === 0) {
    const empty = document.createElement("span");
    empty.className = "legend-item";
    empty.textContent = "No vendors for this store.";
    els.legend.append(empty);
    return;
  }

  for (const vendor of state.vendors) {
    const item = document.createElement("span");
    item.className = "legend-item";
    item.innerHTML = `<span class="swatch"></span><span></span>`;
    item.querySelector(".swatch").style.background = vendor.color;
    item.querySelector("span:last-child").textContent = vendor.name;
    els.legend.append(item);
  }
}

function renderDayDialog() {
  const selected = state.selectedDate;
  const invoices = state.invoices.filter((invoice) => invoice.date === selected);
  els.dialogDate.textContent = dateFormatter.format(parseIsoDate(selected));
  els.invoiceVendor.disabled = state.vendors.length === 0;
  els.invoiceForm.querySelector("button").disabled = state.vendors.length === 0;
  els.dayInvoices.replaceChildren();

  if (invoices.length === 0) {
    const empty = document.createElement("p");
    empty.className = "eyebrow";
    empty.textContent = "No invoices for this day.";
    els.dayInvoices.append(empty);
    return;
  }

  for (const invoice of invoices) {
    const row = document.createElement("div");
    row.className = "invoice-row";
    const label = document.createElement("span");
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = invoice.vendor_color;
    label.append(swatch, document.createTextNode(invoice.vendor_name));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deleteInvoice(invoice.id));
    row.append(label, remove);
    els.dayInvoices.append(row);
  }
}

async function loadStores() {
  state.stores = await api("/api/stores");
  if (!state.selectedStoreId && state.stores.length > 0) {
    state.selectedStoreId = state.stores[0].id;
    await loadStoreData();
  }
  render();
}

async function loadStoreData() {
  if (!state.selectedStoreId) {
    state.vendors = [];
    state.invoices = [];
    return;
  }
  const { year, month } = yearMonth();
  const [vendors, invoices] = await Promise.all([
    api(`/api/stores/${state.selectedStoreId}/vendors`),
    api(`/api/stores/${state.selectedStoreId}/invoices?year=${year}&month=${month}`),
  ]);
  state.vendors = vendors;
  state.invoices = invoices;
}

async function selectStore(storeId) {
  state.selectedStoreId = storeId;
  await loadStoreData();
  render();
}

function render() {
  renderStores();
  renderVendors();
  renderCalendar();
}

async function addStore(event) {
  event.preventDefault();
  const name = els.storeName.value.trim();
  if (!name) return;
  try {
    const store = await api("/api/stores", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    els.storeName.value = "";
    state.stores.push(store);
    state.stores.sort((a, b) => a.name.localeCompare(b.name));
    await selectStore(store.id);
  } catch (error) {
    showToast(error.message);
  }
}

async function addVendor(event) {
  event.preventDefault();
  if (!state.selectedStoreId) return;

  const name = els.vendorName.value.trim();
  const color = els.vendorHex.value.trim();
  if (!name) return;

  try {
    await api(`/api/stores/${state.selectedStoreId}/vendors`, {
      method: "POST",
      body: JSON.stringify({ name, color }),
    });
    els.vendorName.value = "";
    await loadStoreData();
    render();
  } catch (error) {
    showToast(error.message);
  }
}

function openDayDialog(date) {
  state.selectedDate = date;
  renderDayDialog();
  els.dayDialog.showModal();
}

async function addInvoice(event) {
  event.preventDefault();
  if (!state.selectedStoreId || !state.selectedDate || state.vendors.length === 0) return;

  try {
    await api(`/api/stores/${state.selectedStoreId}/invoices`, {
      method: "POST",
      body: JSON.stringify({
        vendor_id: Number(els.invoiceVendor.value),
        date: state.selectedDate,
      }),
    });
    await loadStoreData();
    render();
    renderDayDialog();
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteInvoice(invoiceId) {
  try {
    await api(`/api/invoices/${invoiceId}`, { method: "DELETE" });
    await loadStoreData();
    render();
    renderDayDialog();
  } catch (error) {
    showToast(error.message);
  }
}

async function changeMonth(offset) {
  state.visibleDate = new Date(
    state.visibleDate.getFullYear(),
    state.visibleDate.getMonth() + offset,
    1,
  );
  await loadStoreData();
  render();
}

async function goToday() {
  const today = new Date();
  state.visibleDate = new Date(today.getFullYear(), today.getMonth(), 1);
  await loadStoreData();
  render();
}

function syncColorFromPicker() {
  els.vendorHex.value = els.vendorColor.value;
}

function syncColorFromHex() {
  const value = els.vendorHex.value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(value)) {
    els.vendorColor.value = value;
  }
}

function exportCalendar() {
  const store = currentStore();
  if (!store) return;

  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 1220;
  const ctx = canvas.getContext("2d");
  const margin = 70;
  const headerHeight = 128;
  const weekdayHeight = 46;
  const cellWidth = (canvas.width - margin * 2) / 7;
  const cellHeight = 132;
  const gridTop = margin + headerHeight + weekdayHeight;
  const grouped = invoicesByDate();
  const monthIndex = state.visibleDate.getMonth();
  const days = daysForCalendar(state.visibleDate.getFullYear(), monthIndex);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#1f2933";
  ctx.font = "700 46px system-ui, sans-serif";
  ctx.fillText(store.name, margin, margin + 40);
  ctx.fillStyle = "#667085";
  ctx.font = "500 30px system-ui, sans-serif";
  ctx.fillText(monthFormatter.format(state.visibleDate), margin, margin + 86);

  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  ctx.fillStyle = "#f1f4ed";
  ctx.fillRect(margin, margin + headerHeight, cellWidth * 7, weekdayHeight);
  ctx.strokeStyle = "#d9dfd1";
  ctx.strokeRect(margin, margin + headerHeight, cellWidth * 7, weekdayHeight);
  ctx.fillStyle = "#667085";
  ctx.font = "700 18px system-ui, sans-serif";
  weekdays.forEach((weekday, index) => {
    ctx.fillText(weekday, margin + index * cellWidth + 18, margin + headerHeight + 30);
  });

  days.forEach((date, index) => {
    const column = index % 7;
    const row = Math.floor(index / 7);
    const x = margin + column * cellWidth;
    const y = gridTop + row * cellHeight;
    const dateIso = isoDate(date);
    const isOutside = date.getMonth() !== monthIndex;

    ctx.fillStyle = isOutside ? "#f8faf5" : "#ffffff";
    ctx.fillRect(x, y, cellWidth, cellHeight);
    ctx.strokeStyle = "#d9dfd1";
    ctx.strokeRect(x, y, cellWidth, cellHeight);
    ctx.fillStyle = isOutside ? "#98a295" : "#1f2933";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText(String(date.getDate()), x + 16, y + 32);

    const invoices = grouped[dateIso] || [];
    invoices.forEach((invoice, dotIndex) => {
      const dotX = x + 20 + (dotIndex % 9) * 18;
      const dotY = y + 58 + Math.floor(dotIndex / 9) * 18;
      ctx.beginPath();
      ctx.fillStyle = invoice.vendor_color;
      ctx.arc(dotX, dotY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.stroke();
    });
  });

  const legendTop = gridTop + cellHeight * 6 + 46;
  ctx.fillStyle = "#1f2933";
  ctx.font = "700 24px system-ui, sans-serif";
  ctx.fillText("Key", margin, legendTop);
  ctx.font = "500 20px system-ui, sans-serif";
  state.vendors.forEach((vendor, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = margin + column * 410;
    const y = legendTop + 42 + row * 34;
    ctx.beginPath();
    ctx.fillStyle = vendor.color;
    ctx.arc(x + 8, y - 7, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.stroke();
    ctx.fillStyle = "#1f2933";
    ctx.fillText(vendor.name, x + 24, y);
  });

  const link = document.createElement("a");
  const safeStoreName = store.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const { year, month } = yearMonth();
  link.download = `${safeStoreName || "store"}-${year}-${String(month).padStart(2, "0")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function bindEvents() {
  els.storeForm.addEventListener("submit", addStore);
  els.vendorForm.addEventListener("submit", addVendor);
  els.invoiceForm.addEventListener("submit", addInvoice);
  els.prevMonth.addEventListener("click", () => changeMonth(-1));
  els.nextMonth.addEventListener("click", () => changeMonth(1));
  els.todayMonth.addEventListener("click", goToday);
  els.exportMonth.addEventListener("click", exportCalendar);
  els.vendorColor.addEventListener("input", syncColorFromPicker);
  els.vendorHex.addEventListener("input", syncColorFromHex);
}

async function init() {
  bindEvents();
  state.visibleDate = new Date(state.visibleDate.getFullYear(), state.visibleDate.getMonth(), 1);
  try {
    await loadStores();
  } catch (error) {
    showToast(error.message);
  }
}

init();
