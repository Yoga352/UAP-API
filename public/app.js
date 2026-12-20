const API = "/api/v1";
let token = localStorage.getItem("rimba-token");
let equipment = [];
let availableForDates = [];
let chatHistory = [];
const chatSizes = ["small", "medium", "large"];
const chatSizeLabels = { small: "kecil", medium: "sedang", large: "besar" };

const byId = (id) => document.getElementById(id);
const message = (id, text, kind = "") => {
  const element = byId(id);
  element.textContent = text;
  element.className = `message ${kind}`.trim();
};

function addChatBubble(role, content) {
  const bubble = document.createElement("article");
  bubble.className = `chat-bubble chat-${role}`;
  const label = document.createElement("strong");
  label.textContent = role === "user" ? "Anda" : "Asisten";
  const text = document.createElement("p");
  text.textContent = content;
  bubble.append(label, text);
  byId("chat-messages").append(bubble);
  byId("chat-messages").scrollTop = byId("chat-messages").scrollHeight;
}

function resetChat() {
  chatHistory = [];
  byId("chat-messages").replaceChildren();
  addChatBubble("assistant", "Halo! Saya hanya menjawab pertanyaan tentang inventaris, stok, dan alur penyewaan alat camping. Saya tidak menulis kode atau menjawab topik lain.");
  message("chat-status", "");
}

function setChatOpen(open, restoreFocus = true) {
  const panel = byId("chat-panel");
  const toggle = byId("chat-toggle");
  panel.hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Sembunyikan chatbot" : "Buka chatbot");
  if (restoreFocus) {
    if (open) byId("chat-input").focus();
    else toggle.focus();
  }
}

function setChatSize(size) {
  const selectedSize = chatSizes.includes(size) ? size : "medium";
  const panel = byId("chat-panel");
  const button = byId("chat-size-toggle");
  panel.dataset.size = selectedSize;
  panel.style.removeProperty("width");
  panel.style.removeProperty("height");
  button.textContent = selectedSize[0].toUpperCase();
  button.setAttribute("aria-label", `Ukuran chatbot ${chatSizeLabels[selectedSize]}. Klik untuk mengubah ukuran.`);
  button.title = `Ukuran: ${chatSizeLabels[selectedSize]}. Klik untuk mengubah.`;
  localStorage.setItem("rimba-chat-size", selectedSize);
}

async function request(path, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) logout(false);
    throw new Error(payload.error || `Permintaan gagal (${response.status}).`);
  }
  return payload;
}

function logout(showLogin = true) {
  const oldToken = token;
  token = null;
  setChatOpen(false, false);
  localStorage.removeItem("rimba-token");
  byId("app-panel").hidden = true;
  byId("logout-button").hidden = true;
  if (showLogin) byId("login-panel").hidden = false;
  if (oldToken) {
    fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${oldToken}`, Accept: "application/json" },
    }).catch(() => {});
  }
}

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function table(headers, rows) {
  const wrapper = document.createElement("table");
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  headers.forEach((value) => {
    const th = document.createElement("th");
    th.textContent = value;
    headerRow.append(th);
  });
  head.append(headerRow);
  wrapper.append(head);
  const body = document.createElement("tbody");
  rows.forEach((cells) => {
    const row = document.createElement("tr");
    cells.forEach((cell) => {
      const td = document.createElement("td");
      if (cell instanceof Node) td.append(cell);
      else td.textContent = String(cell ?? "");
      row.append(td);
    });
    body.append(row);
  });
  wrapper.append(body);
  return wrapper;
}

function capacityLabel(item) {
  return item.capacity_value === null || item.capacity_value === undefined
    ? "—"
    : `${item.capacity_value} ${item.capacity_unit}`;
}

function statusLabel(status) {
  return {
    reserved: "Dipesan",
    collected: "Diambil",
    returned: "Kembali",
    cancelled: "Batal",
  }[status] || status;
}

function renderEquipment(rows) {
  const names = { tent: "Tenda", bag: "Tas", stove: "Kompor", other: "Lainnya" };
  byId("equipment-list").replaceChildren(
    table(
      ["Alat", "Jenis", "Kapasitas", "Stok total"],
      rows.map((item) => [item.name, names[item.category] || item.category, capacityLabel(item), item.total_stock]),
    ),
  );
}

function itemSummary(items) {
  return items.map((item) => `${item.name} × ${item.quantity}`).join(", ") || "—";
}

function statusActions(rental) {
  const container = document.createElement("div");
  container.className = "actions";
  const addAction = (label, nextStatus, className = "button button-small") => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", async () => {
      try {
        await request(`/rentals/${rental.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        });
        await refreshWatchlist();
      } catch (error) {
        window.alert(error.message);
      }
    });
    container.append(button);
  };
  if (rental.status === "reserved") {
    addAction("Tandai diambil", "collected");
    addAction("Batalkan", "cancelled", "button button-small button-danger");
  } else if (rental.status === "collected") {
    addAction("Tandai kembali", "returned");
  }
  return container;
}

async function refreshWatchlist() {
  const response = await request("/watchlist");
  if (response.data.length === 0) {
    byId("watchlist").innerHTML = '<p class="empty">Belum ada transaksi yang menunggu pengembalian.</p>';
    return;
  }
  byId("watchlist").replaceChildren(
    table(
      ["Penyewa", "HP", "Alat", "Tanggal kembali", "Status", "Tindakan"],
      response.data.map((rental) => {
        const due = document.createElement("span");
        due.textContent = formatDate(rental.return_date);
        if (rental.overdue) due.className = "overdue";
        const status = document.createElement("span");
        status.className = `badge ${rental.overdue ? "badge-danger" : ""}`;
        status.textContent = `${statusLabel(rental.status)}${rental.overdue ? " · Terlambat" : ""}`;
        return [
          rental.renter_name,
          rental.phone,
          itemSummary(rental.items),
          due,
          status,
          statusActions(rental),
        ];
      }),
    ),
  );
}

function clearRentalItems() {
  byId("rental-items").replaceChildren();
}

function addRentalRow(selectedId = "", quantity = 1, availableRows = equipment) {
  const row = document.createElement("div");
  row.className = "rental-item-row";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Alat");
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Pilih alat";
  select.append(placeholder);
  availableRows.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = `${item.name} (${item.available_quantity ?? item.total_stock} tersedia)`;
    option.dataset.available = item.available_quantity ?? item.total_stock;
    if (String(item.id) === String(selectedId)) option.selected = true;
    select.append(option);
  });
  const amount = document.createElement("input");
  amount.type = "number";
  amount.min = "1";
  amount.value = quantity;
  amount.setAttribute("aria-label", "Jumlah");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-outline button-small";
  remove.textContent = "Hapus";
  remove.addEventListener("click", () => row.remove());
  row.append(select, amount, remove);
  byId("rental-items").append(row);
}

async function refreshAvailability() {
  const form = byId("rental-form");
  const from = form.elements.pickup_date.value;
  const to = form.elements.return_date.value;
  equipment = (await request("/equipment")).data;
  let rows = equipment.map((item) => ({ ...item, available_quantity: item.total_stock }));
  if (from && to) {
    rows = (await request(`/equipment?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)).data;
  }
  availableForDates = rows;
  const current = [...byId("rental-items").querySelectorAll(".rental-item-row")].map((row) => ({
    id: row.querySelector("select").value,
    quantity: row.querySelector('input[type="number"]').value,
  }));
  clearRentalItems();
  current.forEach((item) => addRentalRow(item.id, item.quantity, rows));
  if (current.length === 0) addRentalRow("", 1, rows);
  return rows;
}

async function loadApp() {
  byId("login-panel").hidden = true;
  byId("app-panel").hidden = false;
  byId("logout-button").hidden = false;
  try {
    await Promise.all([refreshWatchlist(), refreshEquipment(), refreshAvailability()]);
  } catch (error) {
    message("login-message", error.message, "error");
    logout(false);
    byId("login-panel").hidden = false;
  }
}

async function refreshEquipment() {
  equipment = (await request("/equipment")).data;
  availableForDates = equipment.map((item) => ({ ...item, available_quantity: item.total_stock }));
  renderEquipment(equipment);
}

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  message("login-message", "Memeriksa akun...");
  try {
    const result = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
    });
    token = result.token;
    localStorage.setItem("rimba-token", token);
    message("login-message", "");
    await loadApp();
  } catch (error) {
    message("login-message", error.message, "error");
  }
});

byId("logout-button").addEventListener("click", () => logout());

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((tab) => {
      const selected = tab === button;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll(".tab-content").forEach((panel) => {
      panel.hidden = panel.id !== `tab-${button.dataset.tab}`;
    });
  });
  button.addEventListener("keydown", (event) => {
    const tabs = [...document.querySelectorAll(".tab")];
    const index = tabs.indexOf(button);
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  });
});

byId("refresh-watchlist").addEventListener("click", () => refreshWatchlist().catch((error) => window.alert(error.message)));
byId("refresh-equipment").addEventListener("click", () => refreshEquipment().catch((error) => window.alert(error.message)));

byId("equipment-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const data = Object.fromEntries(new FormData(formElement));
  data.total_stock = Number(data.total_stock);
  data.capacity_value = data.capacity_value ? Number(data.capacity_value) : null;
  data.capacity_unit = data.capacity_unit.trim() || null;
  try {
    await request("/equipment", { method: "POST", body: JSON.stringify(data) });
    formElement.reset();
    message("equipment-message", "Alat berhasil ditambahkan.", "success");
    await Promise.all([refreshEquipment(), refreshAvailability()]);
  } catch (error) {
    message("equipment-message", error.message, "error");
  }
});

byId("add-rental-item").addEventListener("click", () => addRentalRow("", 1, availableForDates));
byId("rental-form").elements.pickup_date.addEventListener("change", () => refreshAvailability().catch((error) => message("rental-message", error.message, "error")));
byId("rental-form").elements.return_date.addEventListener("change", () => refreshAvailability().catch((error) => message("rental-message", error.message, "error")));

byId("recommend-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const form = byId("rental-form");
  const input = {
    story: byId("ai-story").value,
    pickup_date: form.elements.pickup_date.value,
    return_date: form.elements.return_date.value,
  };
  if (byId("ai-people").value) input.people_count = Number(byId("ai-people").value);
  if (byId("ai-nights").value) input.nights = Number(byId("ai-nights").value);
  if (byId("ai-weather").value) input.weather = byId("ai-weather").value;
  button.disabled = true;
  message("ai-message", "Meminta rekomendasi...");
  try {
    const result = await request("/ai/recommend", { method: "POST", body: JSON.stringify(input) });
    if (!result.available) {
      message("ai-message", `${result.error} Anda tetap dapat memilih alat secara manual.`, "error");
      return;
    }
    const rows = await refreshAvailability();
    const recommended = result.recommendation.items;
    clearRentalItems();
    recommended.forEach((item) => addRentalRow(item.equipment_id, item.quantity, rows));
    if (recommended.length === 0) addRentalRow("", 1, rows);
    message("ai-message", result.recommendation.summary || "Rekomendasi siap ditinjau. Ubah pilihan bila diperlukan.", "success");
  } catch (error) {
    message("ai-message", `${error.message} Anda tetap dapat memilih alat secara manual.`, "error");
  } finally {
    button.disabled = false;
  }
});

byId("rental-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const items = [...byId("rental-items").querySelectorAll(".rental-item-row")].map((row) => ({
    equipment_id: Number(row.querySelector("select").value),
    quantity: Number(row.querySelector('input[type="number"]').value),
  })).filter((item) => item.equipment_id > 0);
  const data = {
    renter_name: form.get("renter_name"),
    phone: form.get("phone"),
    pickup_date: form.get("pickup_date"),
    return_date: form.get("return_date"),
    items,
  };
  try {
    const result = await request("/rentals", { method: "POST", body: JSON.stringify(data) });
    message("rental-message", `Pesanan #${result.data.id} berhasil disimpan dengan status dipesan.`, "success");
    formElement.reset();
    clearRentalItems();
    addRentalRow();
    await Promise.all([refreshWatchlist(), refreshAvailability()]);
  } catch (error) {
    message("rental-message", error.message, "error");
  }
});

byId("history-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const phone = new FormData(event.currentTarget).get("phone");
  const target = byId("history-results");
  target.textContent = "Mencari riwayat...";
  try {
    const result = await request(`/tenants/history?phone=${encodeURIComponent(phone)}`);
    if (result.data.length === 0) {
      target.innerHTML = '<p class="empty">Belum ada riwayat untuk nomor ini.</p>';
      return;
    }
    target.replaceChildren(
      table(
        ["Tanggal sewa", "Nama", "Alat", "Status", "Catatan"],
        result.data.map((rental) => [
          `${formatDate(rental.pickup_date)} – ${formatDate(rental.return_date)}`,
          rental.renter_name,
          itemSummary(rental.items),
          statusLabel(rental.status),
          rental.status === "cancelled" ? "Dibatalkan" : rental.late ? "Terlambat" : "—",
        ]),
      ),
    );
  } catch (error) {
    target.textContent = error.message;
  }
});

byId("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = byId("chat-input");
  const question = input.value.trim();
  if (!question) return;

  chatHistory.push({ role: "user", content: question });
  addChatBubble("user", question);
  input.value = "";
  byId("chat-send").disabled = true;
  message("chat-status", "Menunggu jawaban...");
  const payload = { messages: chatHistory.slice(-20) };
  try {
    const result = await request("/ai/chat", { method: "POST", body: JSON.stringify(payload) });
    if (!result.available) {
      chatHistory.pop();
      message("chat-status", result.error || "Chatbot sedang tidak tersedia.", "error");
      return;
    }
    chatHistory.push({ role: "assistant", content: result.reply });
    if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
    addChatBubble("assistant", result.reply);
    message("chat-status", "");
  } catch (error) {
    chatHistory.pop();
    message("chat-status", error.message, "error");
  } finally {
    byId("chat-send").disabled = false;
    input.focus();
  }
});

byId("clear-chat").addEventListener("click", resetChat);
byId("chat-toggle").addEventListener("click", () => setChatOpen(byId("chat-panel").hidden));
byId("chat-close").addEventListener("click", () => setChatOpen(false));
byId("chat-size-toggle").addEventListener("click", () => {
  const currentIndex = chatSizes.indexOf(byId("chat-panel").dataset.size);
  setChatSize(chatSizes[(currentIndex + 1) % chatSizes.length]);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !byId("chat-panel").hidden) {
    setChatOpen(false);
  }
});
setChatSize(localStorage.getItem("rimba-chat-size") || "medium");
resetChat();

if (token) loadApp();
