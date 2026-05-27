const items = [
  { title: "Picture of someone in an Irish shirt", image: "assets/squares/square-01.jpg" },
  { title: "Photo splitting the G on a pint of Guinness", image: "assets/squares/square-02.jpg" },
  { title: "Photo with a ginger (not in the group)", image: "assets/squares/square-03.jpg" },
  { title: "A Glasgow Rangers top", image: "assets/squares/square-04.jpg" },
  { title: "A Glasgow Celtic top", image: "assets/squares/square-05.jpg" },
  { title: "A Guinness toucan bird", image: "assets/squares/square-06.jpg" },
  { title: "Jager bomb", image: "assets/squares/square-07.jpg" },
  { title: "Dog in the pub", image: "assets/squares/square-08.jpg" },
  { title: "Photo with a bouncer", image: "assets/squares/square-09.jpg" },
  { title: "Complete a shoey", image: "assets/squares/square-10.jpg" },
  { title: "Wonderwall playing", image: "assets/squares/square-11.jpg" },
  { title: "Pint of Guinness", image: "assets/squares/square-12.jpg" },
  { title: "A fiddle instrument", image: "assets/squares/square-13.jpg" },
  { title: "Baby Guinness shot", image: "assets/squares/square-14.jpg" },
  { title: "A can of Irn-Bru", image: "assets/squares/square-15.jpg" },
  { title: "Tennent's Lager T logo", image: "assets/squares/square-16.jpg" },
  { title: "Fontaines D.C. T-shirt", image: "assets/squares/square-17.jpg" },
  { title: "An Australian person (Jamie does not count)", image: "assets/squares/square-18.jpg" },
  { title: "Someone who graduated from Trinity College", image: "assets/squares/square-19.jpg" },
  { title: "Skull your pint", image: "assets/squares/square-20.jpg" }
];

const legacyStorageKey = "dublin-pub-bingo-marked";
const markedStoragePrefix = "dublin-pub-bingo-marked-";
const playerKey = "dublin-pub-bingo-player";
const adminActiveKey = "dublin-pub-bingo-admin-active";
const gamePanel = document.querySelector("#game-panel");
const board = document.querySelector("#board");
const template = document.querySelector("#square-template");
const markedCount = document.querySelector("#marked-count");
const progressFill = document.querySelector("#progress-fill");
const completionOverlay = document.querySelector("#completion-overlay");
const resetButton = document.querySelector("#reset-button");
const joinForm = document.querySelector("#join-form");
const playerNameInput = document.querySelector("#player-name");
const joinMessage = document.querySelector("#join-message");
const playerChip = document.querySelector("#player-chip");
const currentPlayerName = document.querySelector("#current-player-name");
const changePlayerButton = document.querySelector("#change-player-button");
const leaderboardList = document.querySelector("#leaderboard-list");
const connectionStatus = document.querySelector("#connection-status");
const adminToggle = document.querySelector("#admin-toggle");
const adminPanel = document.querySelector("#admin-panel");
const adminClose = document.querySelector("#admin-close");
const adminLogin = document.querySelector("#admin-login");
const adminPasswordInput = document.querySelector("#admin-password");
const adminMessage = document.querySelector("#admin-message");
const adminTools = document.querySelector("#admin-tools");
const adminRefresh = document.querySelector("#admin-refresh");
const adminPlayerList = document.querySelector("#admin-player-list");

let player = loadPlayer();
let marked = new Set(loadMarked(player));
let eventSource;
let syncTimeout;
let adminPassword = sessionStorage.getItem("dublin-pub-bingo-admin-password") || "";
let adminActive = sessionStorage.getItem(adminActiveKey) === "true" && Boolean(adminPassword);

function markedStorageKey(currentPlayer = player) {
  return currentPlayer ? `${markedStoragePrefix}${currentPlayer.id}` : legacyStorageKey;
}

function loadMarked(currentPlayer = player) {
  try {
    if (!currentPlayer) {
      return [];
    }

    const saved = JSON.parse(localStorage.getItem(markedStorageKey(currentPlayer)));
    return saved || currentPlayer.marked || [];
  } catch {
    return [];
  }
}

function saveMarked() {
  if (!player) {
    return;
  }

  localStorage.setItem(markedStorageKey(player), JSON.stringify([...marked]));
}

function loadPlayer() {
  try {
    return JSON.parse(localStorage.getItem(playerKey));
  } catch {
    return null;
  }
}

function savePlayer(nextPlayer) {
  player = nextPlayer;
  localStorage.setItem(playerKey, JSON.stringify(nextPlayer));
  marked = new Set(loadMarked(nextPlayer));
}

function setAdminActive(active) {
  adminActive = active;
  if (active) {
    sessionStorage.setItem(adminActiveKey, "true");
  } else {
    sessionStorage.removeItem(adminActiveKey);
  }
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  if (!response.ok) {
    const error = new Error(`Request failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

function renderBoard() {
  board.innerHTML = "";

  items.forEach((item, index) => {
    const square = template.content.firstElementChild.cloneNode(true);
    square.dataset.index = String(index);
    square.setAttribute("aria-label", `${index + 1}. ${item.title}`);
    square.setAttribute("aria-pressed", marked.has(index) ? "true" : "false");
    square.querySelector(".square-number").textContent = `${index + 1}.`;
    const image = square.querySelector(".square-image");
    image.src = item.image;
    image.alt = "";
    square.querySelector(".square-title").textContent = item.title;
    square.addEventListener("click", () => toggleSquare(index, square));
    board.append(square);
  });

  updateStatus();
}

function toggleSquare(index, square) {
  if (marked.has(index)) {
    marked.delete(index);
    square.setAttribute("aria-pressed", "false");
  } else {
    marked.add(index);
    square.setAttribute("aria-pressed", "true");
  }

  saveMarked();
  updateStatus();
  scheduleSync();
}

function hasCompletedCard(markedItems) {
  return markedItems.size === items.length;
}

function updateStatus() {
  const markedTotal = marked.size;
  const progress = Math.round((markedTotal / items.length) * 100);
  const completed = hasCompletedCard(marked);

  markedCount.textContent = `${markedTotal}/${items.length}`;
  progressFill.style.width = `${progress}%`;
  completionOverlay.hidden = adminActive || !completed;
}

function updateJoinState() {
  if (adminActive) {
    joinForm.hidden = true;
    playerChip.hidden = true;
    return;
  }

  if (player) {
    joinForm.hidden = true;
    playerChip.hidden = false;
    currentPlayerName.textContent = player.name;
    return;
  }

  joinForm.hidden = false;
  playerChip.hidden = true;
}

function returnToStart() {
  window.location.href = "index.html";
}

function showPlayerView() {
  setAdminActive(false);
  gamePanel.hidden = false;
  adminPanel.hidden = true;
  adminToggle.hidden = false;
  updateJoinState();
  startLiveUpdates();
}

async function showAdminView() {
  setAdminActive(true);
  gamePanel.hidden = true;
  adminToggle.hidden = true;
  adminPanel.hidden = false;
  updateJoinState();
  startLiveUpdates();
  await loadAdminPlayers();
}

function scoreFor(markedItems) {
  const playerMarked = new Set(markedItems);
  return {
    marked: playerMarked.size,
    bingos: hasCompletedCard(playerMarked) ? 1 : 0
  };
}

function renderLeaderboard(players = []) {
  if (players.length === 0) {
    leaderboardList.innerHTML = '<li class="empty-row">No players yet.</li>';
    return;
  }

  leaderboardList.innerHTML = players
    .map((leader, index) => {
      const isCurrentPlayer = player && leader.id === player.id;
      const place = index + 1;
      return `
        <li class="${isCurrentPlayer ? "is-you" : ""}">
          <span class="leader-place">${place}</span>
          <span class="leader-name">${escapeHtml(leader.name)}${isCurrentPlayer ? " <em>you</em>" : ""}</span>
          <span class="leader-score">${leader.bingos ? "Complete" : "In progress"} · ${leader.marked}/20</span>
        </li>
      `;
    })
    .join("");
}

function renderAdminPlayers(players = []) {
  if (players.length === 0) {
    adminPlayerList.innerHTML = '<p class="admin-empty">No players to edit yet.</p>';
    return;
  }

  adminPlayerList.innerHTML = players
    .map((adminPlayer) => {
      const markedItems = new Set(adminPlayer.markedItems);
      const squareButtons = items
        .map((item, index) => `
          <button
            class="admin-square ${markedItems.has(index) ? "is-marked" : ""}"
            type="button"
            data-admin-square="${index}"
            aria-pressed="${markedItems.has(index) ? "true" : "false"}"
            title="${escapeHtml(item.title)}"
          >
            ${index + 1}
          </button>
        `)
        .join("");

      return `
        <article class="admin-player" data-player-id="${adminPlayer.id}">
          <div class="admin-player-head">
            <input class="admin-name" value="${escapeHtml(adminPlayer.name)}" maxlength="24" aria-label="Player name">
            <span>${adminPlayer.bingos ? "Complete" : "In progress"} · ${adminPlayer.marked}/20</span>
          </div>
          <div class="admin-square-grid">${squareButtons}</div>
          <div class="admin-player-actions">
            <button class="primary-button" type="button" data-admin-save>Save</button>
            <button class="danger-button" type="button" data-admin-remove>Remove</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function scheduleSync() {
  window.clearTimeout(syncTimeout);
  syncTimeout = window.setTimeout(syncPlayer, 120);
}

async function syncPlayer() {
  if (!player) {
    return;
  }

  try {
    connectionStatus.textContent = "Live";
    await apiRequest(`/api/players/${player.id}`, {
      method: "PUT",
      body: JSON.stringify({ marked: [...marked] })
    });
  } catch (error) {
    if (error.status === 404) {
      localStorage.removeItem(playerKey);
      player = null;
      marked = new Set();
      renderBoard();
      updateJoinState();
      joinMessage.textContent = "The host reset the game. Join again to get back on the board.";
    }
    connectionStatus.textContent = "Offline";
  }
}

async function joinGame(name) {
  const trimmedName = name.trim();
  if (!trimmedName) {
    joinMessage.textContent = "Add a name first.";
    return;
  }

  try {
    const joinedPlayer = await apiRequest("/api/players", {
      method: "POST",
      body: JSON.stringify({ name: trimmedName, marked: [...marked] })
    });
    savePlayer(joinedPlayer);
    saveMarked();
    renderBoard();
    joinMessage.textContent = "You're in.";
    showPlayerView();
    scheduleSync();
  } catch {
    joinMessage.textContent = "Could not join. Start the event server and try again.";
    connectionStatus.textContent = "Offline";
  }
}

async function loadLeaderboard() {
  try {
    const data = await apiRequest("/api/leaderboard");
    connectionStatus.textContent = "Live";
    renderLeaderboard(data.players);
  } catch {
    connectionStatus.textContent = "Solo";
    renderLeaderboard(player ? [{ ...player, ...scoreFor([...marked]) }] : []);
  }
}

function startLiveUpdates() {
  if (!window.EventSource || eventSource) {
    loadLeaderboard();
    return;
  }

  eventSource = new EventSource("/api/events");
  eventSource.addEventListener("leaderboard", (event) => {
    connectionStatus.textContent = "Live";
    renderLeaderboard(JSON.parse(event.data).players);
  });
  eventSource.addEventListener("error", () => {
    connectionStatus.textContent = "Reconnecting";
  });
}

async function loadAdminPlayers() {
  if (!adminPassword) {
    adminLogin.hidden = false;
    adminTools.hidden = true;
    return;
  }

  try {
    const data = await apiRequest("/api/admin/players", {
      method: "POST",
      body: JSON.stringify({ password: adminPassword })
    });
    adminLogin.hidden = true;
    adminTools.hidden = false;
    adminMessage.textContent = "Unlocked.";
    renderAdminPlayers(data.players);
  } catch {
    sessionStorage.removeItem("dublin-pub-bingo-admin-password");
    adminPassword = "";
    adminLogin.hidden = false;
    adminTools.hidden = true;
    adminMessage.textContent = "Wrong password or server unavailable.";
  }
}

async function saveAdminPlayer(playerCard) {
  const id = playerCard.dataset.playerId;
  const name = playerCard.querySelector(".admin-name").value;
  const markedItems = [...playerCard.querySelectorAll(".admin-square.is-marked")]
    .map((button) => Number(button.dataset.adminSquare));

  await apiRequest(`/api/admin/players/${id}`, {
    method: "PUT",
    body: JSON.stringify({ password: adminPassword, name, marked: markedItems })
  });
  await loadAdminPlayers();
}

async function removeAdminPlayer(playerCard) {
  const id = playerCard.dataset.playerId;
  await apiRequest(`/api/admin/players/${id}`, {
    method: "DELETE",
    body: JSON.stringify({ password: adminPassword })
  });
  await loadAdminPlayers();
}

resetButton.addEventListener("click", () => {
  marked = new Set();
  saveMarked();
  renderBoard();
  scheduleSync();
});

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  joinGame(playerNameInput.value);
});

changePlayerButton.addEventListener("click", () => {
  localStorage.removeItem(playerKey);
  player = null;
  marked = new Set();
  renderBoard();
  updateJoinState();
  returnToStart();
});

adminToggle.addEventListener("click", () => {
  adminPanel.hidden = false;
  loadAdminPlayers();
});

adminClose.addEventListener("click", () => {
  adminPanel.hidden = true;
});

adminLogin.addEventListener("submit", async (event) => {
  event.preventDefault();
  adminPassword = adminPasswordInput.value;

  try {
    await apiRequest("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password: adminPassword })
    });
    sessionStorage.setItem("dublin-pub-bingo-admin-password", adminPassword);
    setAdminActive(true);
    adminPasswordInput.value = "";
    await loadAdminPlayers();
  } catch {
    adminMessage.textContent = "Wrong password.";
  }
});

adminRefresh.addEventListener("click", loadAdminPlayers);

adminPlayerList.addEventListener("click", async (event) => {
  const square = event.target.closest("[data-admin-square]");
  const saveButton = event.target.closest("[data-admin-save]");
  const removeButton = event.target.closest("[data-admin-remove]");
  const playerCard = event.target.closest(".admin-player");

  if (square) {
    const isMarked = square.classList.toggle("is-marked");
    square.setAttribute("aria-pressed", isMarked ? "true" : "false");
    return;
  }

  if (!playerCard) {
    return;
  }

  try {
    if (saveButton) {
      await saveAdminPlayer(playerCard);
    }

    if (removeButton) {
      const playerName = playerCard.querySelector(".admin-name").value || "this player";
      if (!window.confirm(`Remove ${playerName} from the leaderboard?`)) {
        return;
      }
      await removeAdminPlayer(playerCard);
    }
  } catch {
    adminMessage.textContent = "Admin update failed. Check the password and server.";
  }
});

renderBoard();
updateJoinState();
startLiveUpdates();
if (adminActive) {
  showAdminView();
} else if (player) {
  showPlayerView();
} else {
  returnToStart();
}
