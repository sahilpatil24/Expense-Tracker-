// Basic frontend logic for login/register and simple dashboard interactions
async function api(path, opts = {}) {
  const res = await fetch(
    path,
    Object.assign({ headers: { "Content-Type": "application/json" } }, opts)
  );
  return res.json();
}

// If on index page: wire up auth forms
if (document.getElementById("login-form")) {
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email").value;
    const password = document.getElementById("login-password").value;
    const r = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (r.success) window.location = "/dashboard.html";
    else alert(r.error || "Login failed");
  });

  regForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("reg-name").value;
    const email = document.getElementById("reg-email").value;
    const password = document.getElementById("reg-password").value;
    const r = await api("/api/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    });
    if (r.success) window.location = "/dashboard.html";
    else alert(r.error || "Register failed");
  });
}

// Dashboard page logic
if (document.getElementById("tx-form")) {
  const userNameEl = document.getElementById("user-name");
  const incomeEl = document.getElementById("income");
  const expenseEl = document.getElementById("expense");
  const balanceEl = document.getElementById("balance");
  const txTableBody = document.querySelector("#tx-table tbody");
  const txForm = document.getElementById("tx-form");
  const txCategory = document.getElementById("tx-category");
  const logoutBtn = document.getElementById("logout-btn");

  async function checkAuth() {
    const r = await api("/api/me");
    if (r && r.user) {
      userNameEl.textContent = r.user.name;
      return true;
    }
    window.location = "/";
  }

  async function loadCategories() {
    const cats = await api("/api/categories");
    txCategory.innerHTML = "";
    cats.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.name} (${c.type})`;
      txCategory.appendChild(opt);
    });
  }

  async function loadSummary() {
    const s = await api("/api/summary");
    incomeEl.textContent = `$${parseFloat(s.total_income || 0).toFixed(2)}`;
    expenseEl.textContent = `$${parseFloat(s.total_expense || 0).toFixed(2)}`;
    balanceEl.textContent = `$${parseFloat(s.balance || 0).toFixed(2)}`;
  }

  async function loadTransactions() {
    const rows = await api("/api/transactions");
    txTableBody.innerHTML = "";
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      const localDate = new Date(r.date);
      const formattedDate = localDate.toLocaleString("en-GB", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      tr.innerHTML = `<td>${formattedDate}</td><td>${r.type}</td><td>${
        r.category_name || ""
      }</td><td>$${parseFloat(r.amount).toFixed(2)}</td><td>${
        r.note || ""
      }</td><td><button data-id="${r.id}" class="del-btn">Delete</button></td>`;

      txTableBody.appendChild(tr);
    });

    document.querySelectorAll(".del-btn").forEach((b) =>
      b.addEventListener("click", async (e) => {
        const id = e.target.dataset.id;
        await api("/api/transactions/" + id, { method: "DELETE" });
        await loadTransactions();
        await loadSummary();
      })
    );
  }

  txForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const type = document.getElementById("tx-type").value;
    const category_id = document.getElementById("tx-category").value;
    const amount = document.getElementById("tx-amount").value;
    const date = document.getElementById("tx-date").value;
    const note = document.getElementById("tx-note").value;
    await api("/api/transactions", {
      method: "POST",
      body: JSON.stringify({ type, category_id, amount, date, note }),
    });
    txForm.reset();
    await loadTransactions();
    await loadSummary();
  });

  // Fetch and display budget info
  async function loadBudget() {
    const res = await fetch("/api/budget");
    const data = await res.json();

    const budgetAmount = data.budget || 0;
    const spent = data.spent || 0;
    document.getElementById(
      "budget-amount"
    ).innerText = `$${budgetAmount.toFixed(2)}`;

    const progress = Math.min((spent / budgetAmount) * 100, 100);
    const progressEl = document.getElementById("budget-progress");
    progressEl.style.width = progress + "%";

    const alertEl = document.getElementById("budget-alert");
    alertEl.style.display = spent > budgetAmount ? "block" : "none";
  }

  // Set budget
  document
    .getElementById("budget-set-btn")
    .addEventListener("click", async () => {
      const amount = parseFloat(document.getElementById("budget-input").value);
      if (!amount) return alert("Enter a valid budget");

      const res = await fetch("/api/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      if (res.ok) {
        document.getElementById("budget-input").value = "";
        loadBudget();
      }
    });

  logoutBtn.addEventListener("click", async () => {
    await api("/api/logout", { method: "POST" });
    window.location = "/";
  });

  (async function init() {
    const txDateInput = document.getElementById("tx-date");
    if (txDateInput) {
      const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
      txDateInput.value = today;
    }

    await checkAuth();
    await loadCategories();
    await loadTransactions();
    await loadSummary();
    await loadBudget();
  })();
}
