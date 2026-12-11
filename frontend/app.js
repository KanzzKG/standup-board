/* Standup Board — frontend.
   With the API running it talks to /api/items; without it, updates are kept
   in this browser so the page still works when opened as a static file. */

const API_BASE = "";
const STORE = "standup-board/items/v1";
const STATES = ["today", "blocked", "done"];
const LABEL = { today: "today", blocked: "blocked", done: "done" };

const SEED = [
  {
    id: "seed-1",
    owner: "Aidai",
    state: "today",
    text: "Finishing the login screen, review needed before lunch",
    blocker: "",
  },
  {
    id: "seed-2",
    owner: "Timur",
    state: "blocked",
    text: "Cannot deploy the staging build",
    blocker: "waiting for the API key from the client",
  },
  {
    id: "seed-3",
    owner: "Nurai",
    state: "done",
    text: "Wrote the sprint report and sent it to the team",
    blocker: "",
  },
];

let items = [];
let who = "everyone";
let online = false;

const ui = {
  form: document.getElementById("item-form"),
  note: document.getElementById("note"),
  list: document.getElementById("items"),
  empty: document.getElementById("empty"),
  filters: document.getElementById("filters"),
  summary: document.getElementById("summary"),
  connection: document.getElementById("connection"),
};

/* ---------- transport ---------- */

async function call(path, options) {
  const res = await fetch(API_BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) throw new Error("api answered " + res.status);
  return res.json();
}

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn("storage unavailable", err);
  }
  return SEED.slice();
}

function writeStore() {
  if (online) return;
  try {
    localStorage.setItem(STORE, JSON.stringify(items));
  } catch (err) {
    console.warn("could not store locally", err);
  }
}

async function start() {
  try {
    items = await call("/api/items");
    online = true;
    setConnection("api", "api connected");
  } catch (err) {
    items = readStore();
    online = false;
    setConnection("local", "local mode, api not running");
  }
  draw();
}

function setConnection(state, text) {
  ui.connection.dataset.state = state;
  ui.connection.textContent = text;
}

/* ---------- drawing ---------- */

function counts() {
  const out = { today: 0, blocked: 0, done: 0 };
  items.forEach((i) => { if (out[i.state] !== undefined) out[i.state] += 1; });
  return out;
}

function drawSummary() {
  const c = counts();
  ui.summary.innerHTML = "";
  STATES.forEach((state) => {
    const box = document.createElement("div");
    box.className = "pill";
    box.dataset.state = state;
    const n = document.createElement("b");
    n.textContent = c[state];
    const label = document.createElement("span");
    label.textContent =
      state === "today" ? "in flight today" : state === "blocked" ? "blocked" : "finished";
    box.append(n, label);
    ui.summary.appendChild(box);
  });
}

function drawFilters() {
  const people = ["everyone", ...new Set(items.map((i) => i.owner))];
  ui.filters.innerHTML = "";
  people.forEach((name) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "filter";
    b.textContent = name;
    b.setAttribute("aria-pressed", String(who === name));
    b.addEventListener("click", () => { who = name; draw(); });
    ui.filters.appendChild(b);
  });
}

function drawList() {
  const rows = items.filter((i) => who === "everyone" || i.owner === who);
  ui.list.innerHTML = "";
  ui.empty.hidden = rows.length > 0;

  rows.forEach((item) => {
    const li = document.createElement("li");
    li.className = "item";

    const state = document.createElement("span");
    state.className = "state";
    state.dataset.state = item.state;
    state.textContent = LABEL[item.state] || item.state;

    const body = document.createElement("div");
    body.className = "body";

    const who_ = document.createElement("div");
    who_.className = "who";
    who_.textContent = item.owner;

    const text = document.createElement("p");
    text.className = "text";
    text.textContent = item.text;

    body.append(who_, text);

    if (item.blocker) {
      const blocker = document.createElement("p");
      blocker.className = "blocker";
      blocker.textContent = "blocked by: " + item.blocker;
      body.appendChild(blocker);
    }

    const actions = document.createElement("div");
    actions.className = "item-actions";

    if (item.state !== "done") {
      const finish = document.createElement("button");
      finish.type = "button";
      finish.className = "ghost";
      finish.textContent = "done";
      finish.setAttribute("aria-label", "Mark as done: " + item.text);
      finish.addEventListener("click", () => setState(item.id, "done"));
      actions.appendChild(finish);
    }

    const drop = document.createElement("button");
    drop.type = "button";
    drop.className = "ghost";
    drop.textContent = "remove";
    drop.setAttribute("aria-label", "Remove update: " + item.text);
    drop.addEventListener("click", () => remove(item.id));
    actions.appendChild(drop);

    li.append(state, body, actions);
    ui.list.appendChild(li);
  });
}

function draw() {
  drawSummary();
  drawFilters();
  drawList();
}

/* ---------- actions ---------- */

async function add(item) {
  if (online) {
    try {
      items.unshift(await call("/api/items", { method: "POST", body: JSON.stringify(item) }));
    } catch (err) {
      ui.note.textContent = "api refused the update, kept it locally";
      items.unshift({ ...item, id: "tmp-" + Date.now() });
    }
  } else {
    items.unshift({ ...item, id: "local-" + Date.now() });
    writeStore();
  }
  draw();
}

async function setState(id, state) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  item.state = state;
  if (state === "done") item.blocker = "";
  if (online) {
    try {
      await call("/api/items/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ state }),
      });
    } catch (err) {
      console.warn("could not update on the api", err);
    }
  } else {
    writeStore();
  }
  draw();
}

async function remove(id) {
  items = items.filter((i) => i.id !== id);
  if (online) {
    try {
      await call("/api/items/" + encodeURIComponent(id), { method: "DELETE" });
    } catch (err) {
      console.warn("could not delete on the api", err);
    }
  } else {
    writeStore();
  }
  draw();
}

ui.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const owner = document.getElementById("owner").value.trim();
  const text = document.getElementById("text").value.trim();
  if (!owner || !text) return;

  await add({
    owner,
    text,
    state: document.getElementById("state").value,
    blocker: document.getElementById("blocker").value.trim(),
  });

  ui.form.reset();
  ui.note.textContent = "update posted";
  setTimeout(() => (ui.note.textContent = ""), 2000);
});

start();
