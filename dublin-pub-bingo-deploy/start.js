const playerKey = "dublin-pub-bingo-player";
const legacyStorageKey = "dublin-pub-bingo-marked";
const markedStoragePrefix = "dublin-pub-bingo-marked-";
const adminActiveKey = "dublin-pub-bingo-admin-active";
const playerEntryForm = document.querySelector("#player-entry-form");
const entryPlayerName = document.querySelector("#entry-player-name");
const adminEntryForm = document.querySelector("#admin-entry-form");
const entryAdminPassword = document.querySelector("#entry-admin-password");
const entryMessage = document.querySelector("#entry-message");

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}

playerEntryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = entryPlayerName.value.trim();

  if (!name) {
    entryMessage.textContent = "Enter your name to start playing.";
    return;
  }

  try {
    const player = await apiRequest("/api/players", {
      method: "POST",
      body: JSON.stringify({ name, marked: [] })
    });
    localStorage.setItem(playerKey, JSON.stringify(player));
    localStorage.removeItem(legacyStorageKey);
    localStorage.setItem(`${markedStoragePrefix}${player.id}`, "[]");
    sessionStorage.removeItem(adminActiveKey);
    window.location.href = "game.html";
  } catch {
    entryMessage.textContent = "Could not enter the game. Check the event server.";
  }
});

adminEntryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = entryAdminPassword.value;

  try {
    await apiRequest("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password })
    });
    sessionStorage.setItem("dublin-pub-bingo-admin-password", password);
    sessionStorage.setItem(adminActiveKey, "true");
    window.location.href = "game.html";
  } catch {
    entryMessage.textContent = "Wrong admin password.";
  }
});
