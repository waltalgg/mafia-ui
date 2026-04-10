const STORAGE_KEY = "mafia-ui-state-v1";
const ALLOWED_PLAYER_COUNTS = [8, 9, 10];
const MAX_PLAYERS = 10;
const SYNC_CHANNEL_NAME = "mafia-ui-sync";

const ROLE_LABELS = {
  civilian: "Мирный житель",
  sheriff: "Шериф",
  mafia: "Мафия",
  don: "Дон",
};

const ROLE_SETUP = {
  8: { mafia: 1, don: 1, sheriff: 1, civilian: 5 },
  9: { mafia: 2, don: 1, sheriff: 1, civilian: 5 },
  10: { mafia: 2, don: 1, sheriff: 1, civilian: 6 },
};

const initialStoredState = loadStoredState();

const state = {
  players: initialStoredState.players,
  gameStarted: initialStoredState.gameStarted,
  view: getViewFromHash(),
};

const syncChannel =
  typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(SYNC_CHANNEL_NAME) : null;

const elements = {
  adminViewButton: document.querySelector("#adminViewButton"),
  publicViewButton: document.querySelector("#publicViewButton"),
  adminView: document.querySelector("#adminView"),
  publicView: document.querySelector("#publicView"),
  playerForm: document.querySelector("#playerForm"),
  playerName: document.querySelector("#playerName"),
  bulkNames: document.querySelector("#bulkNames"),
  bulkAddButton: document.querySelector("#bulkAddButton"),
  dealButton: document.querySelector("#dealButton"),
  shuffleNumbersButton: document.querySelector("#shuffleNumbersButton"),
  resetStatusButton: document.querySelector("#resetStatusButton"),
  clearButton: document.querySelector("#clearButton"),
  gameToggleButton: document.querySelector("#gameToggleButton"),
  gameOutcome: document.querySelector("#gameOutcome"),
  playersBoard: document.querySelector("#playersBoard"),
  publicBoard: document.querySelector("#publicBoard"),
  playerCardTemplate: document.querySelector("#playerCardTemplate"),
  publicCardTemplate: document.querySelector("#publicCardTemplate"),
  playerCount: document.querySelector("#playerCount"),
  publicPlayerCount: document.querySelector("#publicPlayerCount"),
  statusMessage: document.querySelector("#statusMessage"),
};

bindEvents();
render();

function bindEvents() {
  elements.adminViewButton.addEventListener("click", () => setView("admin"));
  elements.publicViewButton.addEventListener("click", () => setView("public"));

  window.addEventListener("hashchange", () => {
    state.view = getViewFromHash();
    renderView();
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }

    syncFromStorage();
  });

  window.addEventListener("focus", syncFromStorage);
  window.addEventListener("pageshow", syncFromStorage);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      syncFromStorage();
    }
  });

  if (syncChannel) {
    syncChannel.addEventListener("message", () => {
      syncFromStorage();
    });
  }

  elements.playerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = elements.playerName.value.trim();

    if (!name) {
      setStatus("Введите имя игрока, чтобы добавить его в список.", "error");
      return;
    }

    addPlayers([name]);
    elements.playerName.value = "";
    elements.playerName.focus();
  });

  elements.bulkAddButton.addEventListener("click", () => {
    const names = elements.bulkNames.value
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);

    if (!names.length) {
      setStatus("Вставьте список имен, по одному в строке.", "error");
      return;
    }

    addPlayers(names);
    elements.bulkNames.value = "";
  });

  elements.dealButton.addEventListener("click", dealRolesOnly);
  elements.shuffleNumbersButton.addEventListener("click", shuffleNumbersOnly);
  elements.resetStatusButton.addEventListener("click", resetAliveStatus);
  elements.clearButton.addEventListener("click", clearPlayers);
  elements.gameToggleButton.addEventListener("click", toggleGameStarted);

  elements.playersBoard.addEventListener("click", (event) => {
  if (event.target.closest(".add-player-card")) {
      addQuickPlayer();
      return;
    }

    const card = event.target.closest("[data-player-id]");
    if (!card) {
      return;
    }

    const playerId = card.dataset.playerId;

    if (event.target.closest(".eliminate-button")) {
      setEliminationState(playerId, "killed");
      setStatus("Статус игрока обновлен.");
      return;
    }

    if (event.target.closest(".exile-button")) {
      setEliminationState(playerId, "exiled");
      setStatus("Статус игрока обновлен.");
      return;
    }

    if (event.target.closest(".remove-button")) {
      removePlayer(playerId);
    }
  });

  elements.playersBoard.addEventListener("change", (event) => {
    const card = event.target.closest("[data-player-id]");
    if (!card) {
      return;
    }

    const playerId = card.dataset.playerId;

    if (event.target.matches(".role-select")) {
      updatePlayer(playerId, { role: event.target.value });
      setStatus("Роль игрока обновлена вручную.");
      return;
    }

    if (event.target.matches(".player-name-input")) {
      const nextName = event.target.value.trim();

      if (!nextName) {
        event.target.value = getPlayerName(playerId);
        setStatus("Имя игрока не может быть пустым.", "error");
        return;
      }

      updatePlayer(playerId, { name: nextName });
      setStatus("Имя игрока обновлено.");
      return;
    }

    if (event.target.matches(".player-number-input")) {
      const rawValue = event.target.value.trim();
      const nextValue = rawValue === "" ? null : Number(rawValue);

      if (nextValue !== null) {
        if (!Number.isInteger(nextValue) || nextValue < 1 || nextValue > state.players.length) {
          event.target.value = getPlayerNumber(playerId);
          setStatus(`Номер должен быть от 1 до ${state.players.length}.`, "error");
          return;
        }
      }

      assignUniqueNumber(playerId, nextValue);
      setStatus("Игровой номер обновлен.");
    }
  });
}

function setView(nextView) {
  state.view = nextView;
  window.location.hash = nextView;
  renderView();
}

function getViewFromHash() {
  return window.location.hash === "#public" ? "public" : "admin";
}

function addPlayers(names) {
  const availableSlots = Math.max(0, MAX_PLAYERS - state.players.length);
  const trimmedNames = names.slice(0, availableSlots);

  if (!trimmedNames.length) {
    setStatus("На столе уже максимум 10 игроков.", "error");
    return;
  }

  const nextPlayers = trimmedNames.map((name) => ({
    id: crypto.randomUUID(),
    name,
    role: "civilian",
    number: null,
    alive: true,
    eliminationType: null,
  }));

  state.players.push(...nextPlayers);
  saveState();
  render();
  setStatus(`Добавлено игроков: ${nextPlayers.length}.`);
}

function addQuickPlayer() {
  addPlayers([`Игрок ${state.players.length + 1}`]);
}

function dealRolesOnly() {
  const playerCount = state.players.length;

  if (!ALLOWED_PLAYER_COUNTS.includes(playerCount)) {
    setStatus("Для автоматической раздачи нужно от 8 до 10 игроков.", "error");
    return;
  }

  const roles = buildRolesDeck(playerCount);
  state.players = shuffled([...state.players]).map((player, index) => ({
    ...player,
    role: roles[index],
    alive: true,
    eliminationType: null,
  }));

  saveState();
  render();
  setStatus(`Роли выданы случайно для ${playerCount} игроков.`);
}

function shuffleNumbersOnly() {
  if (!state.players.length) {
    setStatus("Сначала добавьте игроков.", "error");
    return;
  }

  const numbers = shuffled(Array.from({ length: state.players.length }, (_, index) => index + 1));
  state.players = state.players.map((player, index) => ({
    ...player,
    number: numbers[index],
  }));

  saveState();
  render();
  setStatus("Номера игроков перемешаны.");
}

function resetAliveStatus() {
  if (!state.players.length) {
    setStatus("Список игроков пока пуст.", "error");
    return;
  }

  state.players = state.players.map((player) => ({
    ...player,
    alive: true,
    eliminationType: null,
  }));

  saveState();
  render();
  setStatus("Все игроки снова отмечены как живые.");
}

function clearPlayers() {
  if (!state.players.length) {
    setStatus("Стол уже пуст.", "error");
    return;
  }

  const isConfirmed = window.confirm("Очистить стол и удалить всех игроков?");
  if (!isConfirmed) {
    setStatus("Очистка стола отменена.");
    return;
  }

  state.players = [];
  saveState();
  render();
  setStatus("Стол очищен.");
}

function removePlayer(playerId) {
  state.players = state.players.filter((player) => player.id !== playerId);
  saveState();
  render();
  setStatus("Игрок удален из списка.");
}

function setEliminationState(playerId, eliminationType) {
  state.players = state.players.map((player) =>
    player.id === playerId
      ? {
          ...player,
          alive: player.alive ? false : true,
          eliminationType: player.alive ? eliminationType : null,
        }
      : player
  );

  saveState();
  render();
}

function updatePlayer(playerId, patch) {
  state.players = state.players.map((player) =>
    player.id === playerId ? { ...player, ...patch } : player
  );

  saveState();
  render();
}

function assignUniqueNumber(playerId, nextNumber) {
  const currentOwner =
    nextNumber === null
      ? null
      : state.players.find((player) => player.id !== playerId && player.number === nextNumber);

  state.players = state.players.map((player) => {
    if (player.id === playerId) {
      return { ...player, number: nextNumber };
    }

    if (currentOwner && player.id === currentOwner.id) {
      return { ...player, number: null };
    }

    return player;
  });

  saveState();
  render();
}

function buildRolesDeck(playerCount) {
  const setup = ROLE_SETUP[playerCount];
  const roles = [];

  Object.entries(setup).forEach(([role, count]) => {
    for (let index = 0; index < count; index += 1) {
      roles.push(role);
    }
  });

  return shuffled(roles);
}

function render() {
  renderCounter();
  renderView();
  renderAdminBoard();
  renderPublicBoard();
  updateButtonsState();
  renderGameState();
}

function renderView() {
  const isAdminView = state.view === "admin";
  elements.adminView.hidden = !isAdminView;
  elements.publicView.hidden = isAdminView;
  elements.adminViewButton.classList.toggle("is-active", isAdminView);
  elements.publicViewButton.classList.toggle("is-active", !isAdminView);
}

function renderCounter() {
  const count = state.players.length;
  const suffix = count === 1 ? "игрок" : count >= 2 && count <= 4 ? "игрока" : "игроков";
  const label = `${count} ${suffix}`;

  elements.playerCount.textContent = label;
  elements.publicPlayerCount.textContent = label;
}

function renderAdminBoard() {
  elements.playersBoard.innerHTML = "";

  if (!state.players.length) {
    elements.playersBoard.className = "players-board";

    if (!state.gameStarted) {
      const addCard = document.createElement("button");
      addCard.type = "button";
      addCard.className = "add-player-card";
      addCard.innerHTML = '<span class="add-player-plus">+</span><span class="add-player-text">Добавить игрока</span>';
      elements.playersBoard.appendChild(addCard);
      return;
    }

    elements.playersBoard.className = "players-board empty-state";
    elements.playersBoard.textContent = "Пока нет игроков. Добавьте участников слева.";
    return;
  }

  elements.playersBoard.className = "players-board";

  getSortedPlayers().forEach((player) => {
    const card = elements.playerCardTemplate.content.firstElementChild.cloneNode(true);
    card.dataset.playerId = player.id;
    card.classList.add(`role-${player.role}`);

    if (!player.alive) {
      card.classList.add("is-dead");
      card.dataset.deadLabel = getDeadRibbonLabel(player);
    }

    const numberInput = card.querySelector(".player-number-input");
    numberInput.min = "1";
    numberInput.max = String(state.players.length);
    numberInput.value = player.number ?? "";

    card.querySelector(".player-name-input").value = player.name;
    card.querySelector(".player-role-label").textContent = ROLE_LABELS[player.role];
    const eliminateButton = card.querySelector(".eliminate-button");
    const exileButton = card.querySelector(".exile-button");

    eliminateButton.textContent = player.alive ? "Убит" : "Вернуть";
    eliminateButton.title = player.alive ? "Отметить как убитого" : "Вернуть в игру";
    exileButton.textContent = "Изгнан";
    exileButton.title = "Отметить как изгнанного";
    exileButton.hidden = !player.alive;

    const roleSelect = card.querySelector(".role-select");
    roleSelect.value = player.role;

    const badges = card.querySelector(".badges");
    appendRoleBadges(badges, player.role);

    elements.playersBoard.appendChild(card);
  });

  if (!state.gameStarted && state.players.length < MAX_PLAYERS) {
    const addCard = document.createElement("button");
    addCard.type = "button";
    addCard.className = "add-player-card";
    addCard.innerHTML = '<span class="add-player-plus">+</span><span class="add-player-text">Добавить игрока</span>';
    elements.playersBoard.appendChild(addCard);
  }
}

function renderGameState() {
  elements.adminView.classList.toggle("is-game-started", state.gameStarted);
  elements.gameToggleButton.textContent = state.gameStarted ? "Завершение игры" : "Начать игру";

  const outcome = getGameOutcome();
  if (state.gameStarted && outcome) {
    elements.gameOutcome.hidden = false;
    elements.gameOutcome.textContent = outcome;
  } else {
    elements.gameOutcome.hidden = true;
    elements.gameOutcome.textContent = "";
  }
}

function renderPublicBoard() {
  elements.publicBoard.innerHTML = "";

  if (!state.players.length) {
    elements.publicBoard.className = "public-board empty-state";
    elements.publicBoard.textContent = "Пока нет игроков. Откройте админский стол и добавьте участников.";
    return;
  }

  elements.publicBoard.className = "public-board";

  getSortedPlayers().forEach((player) => {
    const card = elements.publicCardTemplate.content.firstElementChild.cloneNode(true);
    card.classList.toggle("is-dead", !player.alive);

    card.querySelector(".public-number").textContent = player.number ?? "—";
    card.querySelector(".public-name").textContent = player.name;
    card.querySelector(".public-status").textContent = player.alive ? "Жив" : getPublicStatusLabel(player);
    card.querySelector(".public-life").textContent = getPublicLifeLabel(player);

    elements.publicBoard.appendChild(card);
  });
}

function getSortedPlayers() {
  const originalOrder = new Map(
    state.players.map((player, index) => [player.id, index])
  );

  return [...state.players].sort((left, right) => {
    const leftNumber = left.number ?? Number.MAX_SAFE_INTEGER;
    const rightNumber = right.number ?? Number.MAX_SAFE_INTEGER;

    if (leftNumber !== rightNumber) {
      return leftNumber - rightNumber;
    }

    return (originalOrder.get(left.id) ?? 0) - (originalOrder.get(right.id) ?? 0);
  });
}

function getPlayerName(playerId) {
  return state.players.find((player) => player.id === playerId)?.name ?? "Игрок";
}

function getPlayerNumber(playerId) {
  return state.players.find((player) => player.id === playerId)?.number ?? "";
}

function toggleGameStarted() {
  if (!state.gameStarted) {
    const validationError = validateGameSetup();
    if (validationError) {
      setStatus(validationError, "error");
      scrollToStatusMessage();
      return;
    }
  }

  state.gameStarted = !state.gameStarted;
  saveState();
  render();
  setStatus(state.gameStarted ? "Игра началась." : "Игра завершена.");
}

function getGameOutcome() {
  const alivePlayers = state.players.filter((player) => player.alive);
  const aliveBlack = alivePlayers.filter((player) => player.role === "mafia" || player.role === "don").length;
  const aliveRed = alivePlayers.filter((player) => player.role === "civilian" || player.role === "sheriff").length;

  if (!alivePlayers.length) {
    return "";
  }

  if (aliveBlack === 0) {
    return "Победа мирных";
  }

  if (aliveBlack >= aliveRed) {
    return "Победа мафии";
  }

  return "";
}

function validateGameSetup() {
  const playerCount = state.players.length;

  if (playerCount < 8 || playerCount > 10) {
    return "Для начала игры нужно от 8 до 10 игроков.";
  }

  const expectedSetup = ROLE_SETUP[playerCount];
  const sheriffCount = state.players.filter((player) => player.role === "sheriff").length;
  const mafiaCount = state.players.filter((player) => player.role === "mafia").length;
  const donCount = state.players.filter((player) => player.role === "don").length;
  const blackCount = mafiaCount + donCount;
  const expectedBlackCount = expectedSetup.mafia + expectedSetup.don;
  const playersWithoutNumber = state.players.filter((player) => player.number === null);

  if (playersWithoutNumber.length > 0) {
    return "Перед началом игры у всех игроков должны быть назначены номера.";
  }

  if (sheriffCount !== expectedSetup.sheriff) {
    return "Перед началом игры должен быть ровно один Шериф.";
  }

  if (blackCount !== expectedBlackCount) {
    return `Перед началом игры должно быть ${expectedBlackCount} черных ролей для состава из ${playerCount} игроков.`;
  }

  if (donCount !== expectedSetup.don) {
    return "Перед началом игры должен быть ровно один Дон.";
  }

  if (mafiaCount !== expectedSetup.mafia) {
    return `Перед началом игры должно быть ${expectedSetup.mafia} игроков с ролью Мафия.`;
  }

  return "";
}

function appendRoleBadges(container, role) {
  if (role === "don") {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.title = "Дон";
    badge.innerHTML = '<span class="badge-ring"></span>';
    container.appendChild(badge);
  }

  if (role === "sheriff") {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.title = "Шериф";
    badge.innerHTML = '<span class="badge-letter">Ш</span>';
    container.appendChild(badge);
  }
}

function getShortEliminationLabel(player) {
  if (player.eliminationType === "exiled") {
    return "Изгнан";
  }

  return "Убит";
}

function getPublicStatusLabel(player) {
  if (player.eliminationType === "exiled") {
    return "Изгнан";
  }

  return "Убит";
}

function getLifeStatusLabel(player, withPrefix) {
  const prefix = withPrefix ? "Статус: " : "";

  if (player.alive) {
    return `${prefix}жив`;
  }

  if (player.eliminationType === "exiled") {
    return `${prefix}изгнан`;
  }

  return `${prefix}убит`;
}

function getDeadRibbonLabel(player) {
  return player.eliminationType === "exiled" ? "ИЗГНАН" : "УБИТ";
}

function getPublicLifeLabel(player) {
  if (player.alive) {
    return "В игре";
  }

  if (player.eliminationType === "exiled") {
    return "👍";
  }

  return "🔫";
}

function updateButtonsState() {
  const disabled = !state.players.length;
  elements.shuffleNumbersButton.disabled = disabled;
  elements.resetStatusButton.disabled = disabled;
  elements.clearButton.disabled = disabled;
}

function setStatus(message, type = "info") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.classList.toggle("status-error", type === "error");

  if (type === "error") {
    flashStatusMessage();
  }
}

function scrollToStatusMessage() {
  elements.statusMessage.scrollIntoView({
    behavior: "smooth",
    block: "center",
  });
}

function flashStatusMessage() {
  elements.statusMessage.classList.remove("status-flash");
  void elements.statusMessage.offsetWidth;
  elements.statusMessage.classList.add("status-flash");
}

function saveState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      players: state.players,
      gameStarted: state.gameStarted,
    })
  );

  syncChannel?.postMessage({ type: "state-updated" });
}

function syncFromStorage() {
  const stored = loadStoredState();
  const nextSerialized = JSON.stringify(stored);
  const currentSerialized = JSON.stringify({
    players: state.players,
    gameStarted: state.gameStarted,
  });

  if (nextSerialized === currentSerialized) {
    return;
  }

  state.players = stored.players;
  state.gameStarted = stored.gameStarted;
  render();
}

function loadStoredState() {
  const rawState = localStorage.getItem(STORAGE_KEY);

  if (!rawState) {
    return { players: [], gameStarted: false };
  }

  try {
    const parsed = JSON.parse(rawState);

    if (!Array.isArray(parsed.players)) {
      return { players: [], gameStarted: false };
    }

    return {
      players: parsed.players.map((player) => ({
        id: player.id || crypto.randomUUID(),
        name: String(player.name || "Игрок"),
        role: ROLE_LABELS[player.role] ? player.role : "civilian",
        number: Number.isInteger(player.number) ? player.number : null,
        alive: player.alive !== false,
        eliminationType:
          player.eliminationType === "killed" || player.eliminationType === "exiled"
            ? player.eliminationType
            : null,
      })),
      gameStarted: parsed.gameStarted === true,
    };
  } catch {
    return { players: [], gameStarted: false };
  }
}

function shuffled(items) {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[nextIndex]] = [copy[nextIndex], copy[index]];
  }

  return copy;
}
