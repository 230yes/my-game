const TOTAL_TIME = 660;
const ANSWER_TIME = 10;
const SAVE_KEY = "lifter_save_v3";
const DEFAULT_DECISION_OFFSET = 6;
const TARGET_BEATS = 50;
const MESSAGE_INTERVAL = 13;

const PERSON_TYPES = [
  { id: "courier", label: "курьер" },
  { id: "elder", label: "пожилой человек" },
  { id: "parent", label: "родитель" },
  { id: "student", label: "студент" },
  { id: "engineer", label: "инженер" }
];

const NAMES = ["Артём", "Ирина", "Михаил", "Светлана", "Даниил", "Олег", "Марина", "Леонид", "Анна", "Егор"];
const DISPATCHER_NAMES = ["Алексей", "Нина", "Сергей", "Кира", "Илья", "Виктория", "Роман", "Оксана"];

const app = document.getElementById("app");
const timerText = document.getElementById("timerText");
const timerCircle = document.getElementById("timerCircle");
const timerBarFill = document.getElementById("timerBarFill");
const chatWindow = document.getElementById("chatWindow");
const typingIndicator = document.getElementById("typingIndicator");
const btnGreen = document.getElementById("btnGreen");
const btnBlue = document.getElementById("btnBlue");
const btnRed = document.getElementById("btnRed");
const answerSection = document.querySelector(".answer-section");
const answerPrompt = document.querySelector(".answer-prompt");
const btnPause = document.getElementById("btnPause");
const pauseOverlay = document.getElementById("pauseOverlay");
const btnResume = document.getElementById("btnResume");
const btnReward = document.getElementById("btnReward");
const overlay = document.getElementById("overlay");
const trustFill = document.getElementById("trustFill");
const fearFill = document.getElementById("fearFill");
const healthFill = document.getElementById("healthFill");
const storyFill = document.getElementById("storyFill");
const npcTypeSelect = document.getElementById("npcTypeSelect");
const npcNameInput = document.getElementById("npcNameInput");
const dispatcherNameInput = document.getElementById("dispatcherNameInput");
const btnRandomNames = document.getElementById("btnRandomNames");
const rotateOverlay = document.getElementById("rotateOverlay");

const menu = document.getElementById("menu");
const btnNew = document.getElementById("btnNew");
const btnContinue = document.getElementById("btnContinue");
const btnReset = document.getElementById("btnReset");
const continueHint = document.getElementById("continueHint");

const ending = document.getElementById("ending");
const endingTitle = document.getElementById("endingTitle");
const endingText = document.getElementById("endingText");
const endingStats = document.getElementById("endingStats");
const btnReplay = document.getElementById("btnReplay");
const btnMenu = document.getElementById("btnMenu");

let state = null;
let timerId = null;
let answerTimerId = null;
let lastTick = null;
let lastMinuteSaved = null;
let gameEnded = false;
let waitingForAnswer = false;
let inDecision = false;
let beats = [];
let lastAnswer = null;
let lastReplyNote = null;
let lastNpcReaction = null;
let lastIntent = null;
let lastChoiceText = null;
let isPaused = false;
let ysdk = null;
let sdkReady = false;
let loadingReadySent = false;
let lastAdTime = 0;
let nextMessageAt = null;
let rewardUsed = false;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function updateTimerUI() {
  timerText.textContent = formatTime(state.timeLeft);
  timerBarFill.style.width = `${Math.max(0, (state.timeLeft / TOTAL_TIME) * 100)}%`;
  updateStatsUI();
  updateStoryUI();

  timerText.classList.remove("warn", "danger");
  timerCircle.classList.remove("flash");

  if (state.timeLeft <= 30) {
    timerText.classList.add("danger");
    timerCircle.classList.add("flash");
  } else if (state.timeLeft <= 120) {
    timerText.classList.add("warn");
  }
}

function updateStatsUI() {
  if (!trustFill || !fearFill || !healthFill) return;
  trustFill.style.width = `${Math.max(0, Math.min(100, state.trust))}%`;
  fearFill.style.width = `${Math.max(0, Math.min(100, state.fear))}%`;
  healthFill.style.width = `${Math.max(0, Math.min(100, state.health))}%`;
}

function updateStoryUI() {
  if (!storyFill || !beats || beats.length === 0) return;
  const progress = Math.min(1, Math.max(0, state.index / beats.length));
  storyFill.style.width = `${progress * 100}%`;
}

function addMessage(text, type, speaker = null) {
  const bubble = document.createElement("div");
  bubble.className = `message ${type}`;
  if (speaker) {
    const nameEl = document.createElement("div");
    nameEl.className = "speaker";
    nameEl.textContent = speaker;
    bubble.appendChild(nameEl);
  }
  const body = document.createElement("div");
  body.className = "message-body";
  body.textContent = text;
  bubble.appendChild(body);
  chatWindow.appendChild(bubble);

  const nodes = Array.from(chatWindow.children);
  if (nodes.length > 10) {
    nodes[0].remove();
  }
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

function showTyping(show) {
  typingIndicator.classList.toggle("hidden", !show);
}

function setButtons(enabled, labels = null) {
  btnGreen.disabled = !enabled;
  btnBlue.disabled = !enabled;
  btnRed.disabled = !enabled;

  if (labels) {
    btnGreen.textContent = labels.green;
    btnBlue.textContent = labels.blue;
    btnRed.textContent = labels.red;
    state.currentOptions = labels;
  }
}

function scheduleNextMessage() {
  if (gameEnded) return;
  const now = Date.now();
  const earliest = nextMessageAt || now;
  const delay = Math.max(1200, earliest - now);
  showTyping(true);
  setTimeout(() => {
    showTyping(false);
    showHumanMessage();
  }, delay);
}

function shuffleAnswerButtons() {
  const buttons = [btnGreen, btnBlue, btnRed].filter(
    (btn) => btn.style.display !== "none"
  );

  for (let i = buttons.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [buttons[i], buttons[j]] = [buttons[j], buttons[i]];
  }

  buttons.forEach((btn) => {
    answerSection.appendChild(btn);
  });
}

function redFlash() {
  overlay.classList.add("show", "red-flash");
  setTimeout(() => overlay.classList.remove("show", "red-flash"), 500);
}

function shakeScreen() {
  app.classList.add("shake");
  setTimeout(() => app.classList.remove("shake"), 300);
}

function vibrate() {
  if (navigator.vibrate) {
    navigator.vibrate(200);
  }
}

function startTimer() {
  if (isPaused) return;
  lastTick = performance.now();
  timerId = setInterval(() => {
    const now = performance.now();
    const delta = (now - lastTick) / 1000;
    lastTick = now;
    state.timeLeft -= delta;

    const currentMinute = Math.floor(state.timeLeft / 60);
    if (currentMinute !== lastMinuteSaved) {
      lastMinuteSaved = currentMinute;
      saveGame();
    }

    updateTimerUI();

    if (state.timeLeft <= 0 && !gameEnded) {
      if (state.index < beats.length) {
        endGame("timeout");
      }
    }
  }, 200);
}

function stopTimer() {
  if (timerId) clearInterval(timerId);
  timerId = null;
}

function startAnswerTimer() {
  if (isPaused) return;
  let remain = state.answerRemain ?? ANSWER_TIME;
  remain = Math.max(0, remain);
  state.answerRemain = remain;
  state.answerDeadline = Date.now() + remain * 1000;
  const prompt = document.querySelector(".answer-prompt");
  prompt.textContent = `Выбери ответ за ${remain} секунд`;
  answerTimerId = setInterval(() => {
    remain -= 0.25;
    state.answerRemain = remain;
    prompt.textContent = `Выбери ответ за ${Math.max(0, Math.ceil(remain))} секунд`;
    if (remain <= 0) {
      clearInterval(answerTimerId);
      answerTimerId = null;
      state.answerRemain = 0;
      handleNoAnswer();
    }
  }, 250);
}

function stopAnswerTimer() {
  if (answerTimerId) clearInterval(answerTimerId);
  answerTimerId = null;
  const prompt = document.querySelector(".answer-prompt");
  prompt.textContent = "Выбери ответ за 10 секунд";
  state.answerRemain = null;
  state.answerDeadline = null;
}

function togglePause() {
  if (gameEnded) return;
  isPaused = !isPaused;
  btnPause.classList.toggle("active", isPaused);
  btnPause.setAttribute("aria-pressed", String(isPaused));
  pauseOverlay.classList.toggle("hidden", !isPaused);

  if (isPaused) {
    stopTimer();
    stopAnswerTimer();
    setButtons(false);
  } else {
    startTimer();
    if (state.waitingForAnswer && state.currentOptions) {
      setButtons(true, state.currentOptions);
      shuffleAnswerButtons();
      startAnswerTimer();
    }
  }
}

function setPauseState(paused) {
  if (gameEnded) return;
  if (isPaused === paused) return;
  isPaused = paused;
  btnPause.classList.toggle("active", isPaused);
  btnPause.setAttribute("aria-pressed", String(isPaused));
  pauseOverlay.classList.toggle("hidden", !isPaused);
  if (isPaused) {
    stopTimer();
    stopAnswerTimer();
    setButtons(false);
  } else {
    startTimer();
    if (state.waitingForAnswer && state.currentOptions) {
      setButtons(true, state.currentOptions);
      shuffleAnswerButtons();
      startAnswerTimer();
    }
  }
  updateRewardButtonState();
}

function updateRewardButtonState() {
  if (!btnReward) return;
  const canUse = sdkReady && !!ysdk?.adv?.showRewardedVideo && !rewardUsed;
  btnReward.disabled = !canUse;
}

function handleNoAnswer() {
  if (gameEnded || !waitingForAnswer) return;
  waitingForAnswer = false;
  state.waitingForAnswer = false;
  state.currentBeatShown = false;
  state.currentBeatInjected = false;
  state.currentBeatData = null;
  stopAnswerTimer();
  setButtons(false);

  applyPenalty(10);
  applyStatChanges({ fear: 8, trust: -6 });
  state.npcReaction = "panic";
  lastNpcReaction = state.npcReaction;
  lastIntent = "support";

  addMessage("Ты молчишь?.. Мне страшно. Я стараюсь держаться.", "human", state.personName);
  nextMessageAt = Date.now() + MESSAGE_INTERVAL * 1000;
  saveGame();

  if (state.index >= beats.length) {
    finishGame();
    return;
  }

  scheduleNextMessage();
}

function applyPenalty(seconds) {
  state.timeLeft -= seconds;
}

function currentTrack() {
  if (state.fear >= 70 || state.trust <= 20) return "panic";
  if (state.trust >= 60 && state.fear <= 40) return "calm";
  return "tense";
}

function applyStatChanges(change) {
  state.fear = clamp(state.fear + (change.fear || 0), 0, 100);
  state.trust = clamp(state.trust + (change.trust || 0), 0, 100);
  state.health = clamp(state.health + (change.health || 0), 0, 100);
  updateStatsUI();
}

function getBeatText(beat, consume = false) {
  const track = currentTrack();
  let base;
  if (typeof beat.text === "function") base = beat.text(track, state);
  else if (typeof beat.text === "string") base = beat.text;
  else base = beat.text[track] || beat.text.tense || beat.text.calm;

  const prefix = consume ? buildLinkLine(beat, lastChoiceText) : "";
  if (prefix) base = `${prefix} ${base}`;

  if (consume) {
    lastReplyNote = null;
    lastIntent = null;
    state.npcReaction = null;
    lastChoiceText = null;
  }

  return base;
}

function getBeatOptions(beat) {
  if (typeof beat.options === "function") return beat.options(state);
  const base = beat.options;
  return base;
}

function chooseAnswer(color, isAuto = false) {
  if (!waitingForAnswer || gameEnded) return;
  waitingForAnswer = false;
  state.waitingForAnswer = false;
  state.currentBeatShown = false;
  stopAnswerTimer();
  setButtons(false);

  if (inDecision) {
    handleDecision(color);
    return;
  }

  const beat = beats[state.index];
  const options = getBeatOptions(beat);
  const text = options[color];
  addMessage(text, "dispatch", `Диспетчер ${state.dispatcherName}`);
  lastReplyNote = isAuto ? buildReplyNote(beat, color) : null;
  lastIntent = inferIntent(beat, color);
  lastChoiceText = text;

  const effect = beat.effects && beat.effects[color] ? beat.effects[color] : null;
  if (effect) {
    applyStatChanges(effect);
    if (effect.timePenalty) applyPenalty(effect.timePenalty);
    if (effect.goal) state.goals[effect.goal] = true;
  }

  if (color === "green") {
    state.greenCount += 1;
    state.redStreak = 0;
  } else if (color === "blue") {
    state.blueCount += 1;
    state.redStreak = 0;
  } else {
    state.redCount += 1;
    state.redStreak += 1;
    applyPenalty(15);
    redFlash();

    if (state.redStreak >= 2) {
      applyPenalty(30);
      applyStatChanges({ fear: 10, trust: -10 });
    }

    if (state.redStreak >= 3) {
      saveGame();
      endGame("panic");
      return;
    }
  }

  if (isAuto) {
    applyPenalty(10);
    applyStatChanges({ fear: 5, trust: -5 });
  }

  state.answers.push(color);
  lastAnswer = color;
  state.npcReaction = computeNpcReaction(color);
  lastNpcReaction = state.npcReaction;
  if (!state.currentBeatInjected) {
    state.index += 1;
  }
  maybeEnqueueBranch(color, beat);
  saveGame();

  if (state.index === state.decisionIndex) {
    setTimeout(() => startDecision(), 1000);
    return;
  }

  if (state.index >= beats.length) {
    finishGame();
    return;
  }

  scheduleNextMessage();
}

function showHumanMessage() {
  if (gameEnded) return;
  if (state.index >= beats.length) {
    finishGame();
    return;
  }
  let beat = beats[state.index];
  let data = null;
  let injected = false;
  if (state.injectedBeatData) {
    data = state.injectedBeatData;
    beat = makeBeat(data);
    injected = true;
    state.injectedBeatData = null;
  }
  state.currentBeatInjected = injected;
  state.currentBeatData = data;
  const text = getBeatText(beat, true);
  addMessage(text, "human", state.personName);
  nextMessageAt = Date.now() + MESSAGE_INTERVAL * 1000;
  state.currentBeatShown = true;
  if (beat.shake) shakeScreen();
  if (beat.panic) vibrate();

  if (beat.checkGoal && !state.goals[beat.checkGoal] && !state.goalPenaltyApplied[beat.checkGoal]) {
    applyPenalty(10);
    applyStatChanges({ fear: 8, trust: -6 });
    state.goalPenaltyApplied[beat.checkGoal] = true;
  }

  const options = getBeatOptions(beat);
  setButtons(true, options);
  shuffleAnswerButtons();
  waitingForAnswer = true;
  state.waitingForAnswer = true;
  startAnswerTimer();
}

function startDecision() {
  if (gameEnded) return;
  inDecision = true;
  state.inDecision = true;
  state.decisionShown = true;
  state.currentBeatShown = true;
  addMessage("Слышен треск металла. Рискнуть открыть дверь сейчас?", "human", state.personName);
  nextMessageAt = Date.now() + MESSAGE_INTERVAL * 1000;
  setButtons(true, {
    green: "РИСКНУТЬ ОТКРЫТЬ",
    blue: "ЖДАТЬ СПАСАТЕЛЕЙ",
    red: ""
  });
  btnRed.style.display = "none";
  shuffleAnswerButtons();
  waitingForAnswer = true;
  state.waitingForAnswer = true;
  startAnswerTimer();
}

function handleDecision(color) {
  waitingForAnswer = false;
  state.waitingForAnswer = false;
  state.currentBeatShown = false;
  stopAnswerTimer();
  setButtons(false);
  btnRed.style.display = "";
  inDecision = false;
  state.inDecision = false;

  const chosen = color === "green" ? "РИСКНУТЬ ОТКРЫТЬ" : "ЖДАТЬ СПАСАТЕЛЕЙ";
  addMessage(chosen, "dispatch", `Диспетчер ${state.dispatcherName}`);

  const trustFactor = state.trust / 100;
  const panicFactor = state.fear / 100;
  const riskChance = color === "green" ? 0.5 + panicFactor * 0.4 - trustFactor * 0.4 : 0.1;

  if (color === "green" && Math.random() < clamp(riskChance, 0.1, 0.9)) {
    endGame("fall");
    return;
  }

  state.index += 1;
  saveGame();
  finishGame();
}

function finishGame() {
  if (gameEnded) return;
  const total = state.greenCount + state.blueCount + state.redCount;
  const greenRatio = total ? state.greenCount / total : 0;
  const redRatio = total ? state.redCount / total : 0;

  if (state.fear >= 80 || redRatio > 0.4) {
    endGame("panic");
    return;
  }

  if (state.timeLeft > 0 && greenRatio >= 0.6 && state.trust >= 65) {
    endGame("good");
    return;
  }

  if (state.timeLeft <= 0 && state.timeLeft >= -30) {
    endGame("neutral");
    return;
  }

  endGame("neutral");
}

function endGame(type) {
  if (gameEnded) return;
  gameEnded = true;
  stopTimer();
  stopAnswerTimer();
  setButtons(false);
  showTyping(false);
  clearSave();

  document.body.dataset.ending = type;

  const spent = Math.max(0, Math.round(TOTAL_TIME - Math.max(state.timeLeft, 0)));
  const endings = buildEndingText(type, state);
  const renderEnding = () => {
    endingTitle.textContent = endings.title;
    endingTitle.style.color = type === "good" ? "#34c759" : "#ff3b30";
    endingText.textContent = endings.text;
    endingStats.innerHTML = `
      <div>Вы ответили за ${spent} секунд</div>
      <div>Зелёных: ${state.greenCount}</div>
      <div>Синих: ${state.blueCount}</div>
      <div>Красных: ${state.redCount}</div>
      <div>Доверие: ${state.trust} • Страх: ${state.fear} • Состояние: ${state.health}</div>
    `;
    ending.classList.remove("hidden");
  };

  showInterstitialAd().then(renderEnding).catch(renderEnding);
}

function buildEndingText(type, state) {
  const name = state.personName;
  const role = state.personType.label;
  const textMap = {
    good: [
      `Спасатели открыли двери, ${name} выбрался и даже нашёл силы поблагодарить. Ты удержал его от паники.`,
      `${name} выбрался. Он обнял ближайшего спасателя и сказал, что ты держал его на связи.`
    ],
    neutral: [
      `${name} вышел, но выглядел потерянным. Он в порядке, но оставил жалобу.`,
      `Спасатели помогли ${name} выбраться. Он жив, но явно в шоке.`
    ],
    panic: [
      `${name} потерял сознание. Его вывели на носилках. Ты мог удержать ситуацию.`,
      `Паника взяла верх, ${name} отключился. Теперь это работа врачей.`
    ],
    fall: [
      `Риск был слишком велик. Кабина сорвалась. ${name} не выжил.`,
      `Лифт сорвался. Экран темнеет. ${name} не удалось спасти.`
    ],
    timeout: [
      `Связь оборвалась. ${name} молчит. Время вышло.`,
      `Ты больше не слышишь ответа. Время ушло.`
    ]
  };

  const list = textMap[type] || textMap.neutral;
  const text = list[Math.floor(Math.random() * list.length)];

  let title = "НЕЙТРАЛЬНО";
  if (type === "good") title = "СПАСЕНИЕ";
  if (type === "panic") title = "ПАНИКА";
  if (type === "fall") title = "ТРАГЕДИЯ";
  if (type === "timeout") title = "ВРЕМЯ ВЫШЛО";

  return {
    title,
    text: `${text} (${role})`
  };
}

function saveGame() {
  const data = {
    index: state.index,
    timeLeft: state.timeLeft,
    answers: state.answers,
    greenCount: state.greenCount,
    blueCount: state.blueCount,
    redCount: state.redCount,
    redStreak: state.redStreak,
    trust: state.trust,
    fear: state.fear,
    health: state.health,
    goals: state.goals,
    goalPenaltyApplied: state.goalPenaltyApplied,
    personType: state.personType,
    personName: state.personName,
    dispatcherName: state.dispatcherName,
    lastAnswer,
    lastReplyNote,
    lastChoiceText,
    npcReaction: state.npcReaction,
    lastNpcReaction,
    lastIntent,
    currentBeatInjected: state.currentBeatInjected,
    currentBeatData: state.currentBeatData,
    injectedBeatData: state.injectedBeatData,
    nextMessageAt,
    currentOptions: state.currentOptions,
    rewardUsed,
    currentBeatShown: state.currentBeatShown,
    decisionIndex: state.decisionIndex,
    waitingForAnswer: state.waitingForAnswer,
    answerRemain: state.answerRemain,
    answerDeadline: state.answerDeadline,
    inDecision: state.inDecision,
    decisionShown: state.decisionShown,
    lastSave: Date.now()
  };
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}

function clearSave() {
  localStorage.removeItem(SAVE_KEY);
}

function loadSave() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function resetState(overrides = null) {
  const person = overrides?.personType || PERSON_TYPES[Math.floor(Math.random() * PERSON_TYPES.length)];
  const name = overrides?.personName || NAMES[Math.floor(Math.random() * NAMES.length)];
  const dispatcher = overrides?.dispatcherName || DISPATCHER_NAMES[Math.floor(Math.random() * DISPATCHER_NAMES.length)];
  state = {
    index: 0,
    timeLeft: TOTAL_TIME,
    answers: [],
    greenCount: 0,
    blueCount: 0,
    redCount: 0,
    redStreak: 0,
    trust: 45,
    fear: 45,
    health: 100,
    goals: {},
    goalPenaltyApplied: {},
    personType: person,
    personName: name,
    dispatcherName: dispatcher,
    waitingForAnswer: false,
    answerRemain: null,
    answerDeadline: null,
    inDecision: false,
    decisionShown: false,
    currentBeatShown: false,
    decisionIndex: 0,
    npcReaction: null,
    currentBeatInjected: false,
    currentBeatData: null,
    injectedBeatData: null,
    currentOptions: null
  };
  lastAnswer = null;
  lastReplyNote = null;
  lastNpcReaction = null;
  lastIntent = null;
  lastChoiceText = null;
  nextMessageAt = null;
  rewardUsed = false;
  lastMinuteSaved = Math.floor(state.timeLeft / 60);
  gameEnded = false;
  waitingForAnswer = false;
  inDecision = false;
  beats = buildBeats(person, name);
  state.decisionIndex = Math.max(0, beats.length - DEFAULT_DECISION_OFFSET);
}

function startGame(fromSave = null, overrides = null) {
  resetState(overrides);
  chatWindow.innerHTML = "";
  ending.classList.add("hidden");
  requestFullscreen();

  if (fromSave) {
    state.index = fromSave.index || 0;
    state.timeLeft = fromSave.timeLeft || TOTAL_TIME;
    state.answers = fromSave.answers || [];
    state.greenCount = fromSave.greenCount || 0;
    state.blueCount = fromSave.blueCount || 0;
    state.redCount = fromSave.redCount || 0;
    state.redStreak = fromSave.redStreak || 0;
    state.trust = fromSave.trust || 45;
    state.fear = fromSave.fear || 45;
    state.health = fromSave.health || 100;
    state.goals = fromSave.goals || {};
    state.goalPenaltyApplied = fromSave.goalPenaltyApplied || {};
    state.personType = fromSave.personType || state.personType;
    state.personName = fromSave.personName || state.personName;
    state.dispatcherName = fromSave.dispatcherName || state.dispatcherName;
    lastAnswer = fromSave.lastAnswer || null;
    lastReplyNote = fromSave.lastReplyNote || null;
    state.npcReaction = fromSave.npcReaction || null;
    lastNpcReaction = fromSave.lastNpcReaction || state.npcReaction;
    lastIntent = fromSave.lastIntent || null;
    lastChoiceText = fromSave.lastChoiceText || null;
    state.currentBeatInjected = !!fromSave.currentBeatInjected;
    state.currentBeatData = fromSave.currentBeatData || null;
    state.injectedBeatData = fromSave.injectedBeatData || null;
    state.currentOptions = fromSave.currentOptions || null;
    nextMessageAt = fromSave.nextMessageAt || null;
    rewardUsed = !!fromSave.rewardUsed;
    state.currentBeatShown = !!fromSave.currentBeatShown;
    state.waitingForAnswer = !!fromSave.waitingForAnswer;
    state.answerRemain = fromSave.answerRemain ?? null;
    state.answerDeadline = fromSave.answerDeadline ?? null;
    state.inDecision = !!fromSave.inDecision;
    state.decisionShown = !!fromSave.decisionShown;
    beats = buildBeats(state.personType, state.personName);
    state.decisionIndex = typeof fromSave.decisionIndex === "number"
      ? fromSave.decisionIndex
      : Math.max(0, beats.length - DEFAULT_DECISION_OFFSET);
    state.decisionIndex = Math.min(
      Math.max(0, state.decisionIndex),
      Math.max(0, beats.length - 1)
    );

    if (Array.isArray(fromSave.answers) && fromSave.answers.length > 0) {
      replayChat(fromSave);
      lastAnswer = fromSave.answers[fromSave.answers.length - 1] || lastAnswer;
    }
  }

  updateTimerUI();
  startTimer();
  updateRewardButtonState();

  if (state.index >= beats.length) {
    finishGame();
  } else {
    if (state.waitingForAnswer) {
      restoreWaitingState();
    } else {
      showHumanMessage();
    }
  }
}

function replayChat(save) {
  let idx = 0;
  save.answers.forEach((color) => {
    if (idx < beats.length) {
      const beat = beats[idx];
      if (!beat) return;
      addMessage(getBeatText(beat, false), "human", state.personName);
      const options = getBeatOptions(beat);
      if (!options || !options[color]) return;
      addMessage(options[color], "dispatch", `Диспетчер ${state.dispatcherName}`);
      idx += 1;
    }
  });
}

function restoreWaitingState() {
  if (gameEnded) return;
  if (state.index >= beats.length) {
    finishGame();
    return;
  }
  if (state.inDecision) {
    if (!state.decisionShown) {
      addMessage("Слышен треск металла. Рискнуть открыть дверь сейчас?", "human");
      state.decisionShown = true;
    }
    setButtons(true, {
      green: "РИСКНУТЬ ОТКРЫТЬ",
      blue: "ЖДАТЬ СПАСАТЕЛЕЙ",
      red: ""
    });
    btnRed.style.display = "none";
    shuffleAnswerButtons();
  } else if (state.index < beats.length) {
    if (!state.currentBeatShown) {
      const beat = state.currentBeatData ? makeBeat(state.currentBeatData) : beats[state.index];
      addMessage(getBeatText(beat, true), "human", state.personName);
      state.currentBeatInjected = !!state.currentBeatData;
      state.currentBeatShown = true;
      if (!nextMessageAt) {
        nextMessageAt = Date.now() + MESSAGE_INTERVAL * 1000;
      }
    }
    const beat = state.currentBeatData ? makeBeat(state.currentBeatData) : beats[state.index];
    const options = getBeatOptions(beat);
    setButtons(true, options);
    shuffleAnswerButtons();
  }

  waitingForAnswer = true;
  state.waitingForAnswer = true;

  if (state.answerDeadline) {
    const remain = (state.answerDeadline - Date.now()) / 1000;
    state.answerRemain = Math.max(0, remain);
  }

  if (state.answerRemain !== null && state.answerRemain <= 0) {
    if (waitingForAnswer && !gameEnded) {
      handleNoAnswer();
    }
  } else {
    startAnswerTimer();
  }
}

function applyAwayPenalty(save) {
  const now = Date.now();
  const awaySeconds = Math.floor((now - (save.lastSave || now)) / 1000);
  if (awaySeconds <= 300) return save;
  save.timeLeft -= awaySeconds;
  return save;
}

function requestFullscreen() {
  const el = document.documentElement;
  if (!el.requestFullscreen || document.fullscreenElement) return;
  const isMobile = window.matchMedia("(pointer: coarse)").matches;
  if (!isMobile) return;
  el.requestFullscreen().catch(() => {});
}

function updateOrientationOverlay() {
  if (!rotateOverlay) return;
  const isMobile = window.matchMedia("(pointer: coarse)").matches;
  const isLandscape = window.matchMedia("(orientation: landscape)").matches;
  rotateOverlay.classList.toggle("hidden", !(isMobile && isLandscape));
}

function randomName() {
  return NAMES[Math.floor(Math.random() * NAMES.length)];
}

function randomDispatcher() {
  return DISPATCHER_NAMES[Math.floor(Math.random() * DISPATCHER_NAMES.length)];
}

function buildOverridesFromMenu() {
  let personType = null;
  if (npcTypeSelect && npcTypeSelect.value && npcTypeSelect.value !== "random") {
    personType = PERSON_TYPES.find((p) => p.id === npcTypeSelect.value) || null;
  }
  const personName = npcNameInput && npcNameInput.value.trim()
    ? npcNameInput.value.trim()
    : null;
  const dispatcherName = dispatcherNameInput && dispatcherNameInput.value.trim()
    ? dispatcherNameInput.value.trim()
    : null;

  return {
    personType,
    personName,
    dispatcherName
  };
}

btnGreen.addEventListener("click", () => chooseAnswer("green"));
btnBlue.addEventListener("click", () => chooseAnswer("blue"));
btnRed.addEventListener("click", () => chooseAnswer("red"));

btnNew.addEventListener("click", () => {
  menu.classList.add("hidden");
  const overrides = buildOverridesFromMenu();
  startGame(null, overrides);
});

btnContinue.addEventListener("click", () => {
  const save = loadSave();
  if (!save) return;
  menu.classList.add("hidden");
  const adjusted = applyAwayPenalty(save);
  if (adjusted.timeLeft <= 0) {
    resetState();
    state.timeLeft = 0;
    endGame("timeout");
    return;
  }
  startGame(adjusted);
});

btnReset.addEventListener("click", () => {
  clearSave();
  btnContinue.disabled = true;
  btnReset.disabled = true;
  continueHint.classList.add("hidden");
});

btnReplay.addEventListener("click", () => {
  ending.classList.add("hidden");
  startGame();
});

btnMenu.addEventListener("click", () => {
  ending.classList.add("hidden");
  openMenu();
});

btnRandomNames.addEventListener("click", () => {
  if (npcNameInput) npcNameInput.value = randomName();
  if (dispatcherNameInput) dispatcherNameInput.value = randomDispatcher();
});

btnPause.addEventListener("click", () => {
  togglePause();
});

if (btnResume) {
  btnResume.addEventListener("click", () => {
    setPauseState(false);
  });
}

if (btnReward) {
  btnReward.addEventListener("click", () => {
    showRewardedAd();
  });
}

if (pauseOverlay) {
  pauseOverlay.addEventListener("click", (event) => {
    if (event.target === pauseOverlay) {
      setPauseState(false);
    }
  });
}

document.addEventListener("contextmenu", (event) => {
  if (event.target.closest("#app")) {
    event.preventDefault();
  }
});

// Allow internal scroll inside the game container while keeping page scroll disabled.

window.addEventListener("resize", updateOrientationOverlay);
window.addEventListener("orientationchange", updateOrientationOverlay);

function initYandexSDK() {
  if (!window.YaGames) return;
  window.YaGames.init()
    .then((sdk) => {
      ysdk = sdk;
      sdkReady = true;

      if (ysdk.environment?.i18n?.lang) {
        document.documentElement.lang = ysdk.environment.i18n.lang;
      }

      if (ysdk.on) {
        ysdk.on("game_api_pause", () => setPauseState(true));
        ysdk.on("game_api_resume", () => setPauseState(false));
      }

      if (menu && !menu.classList.contains("hidden") && ysdk.features?.LoadingAPI && !loadingReadySent) {
        ysdk.features.LoadingAPI.ready();
        loadingReadySent = true;
      }

      updateRewardButtonState();
    })
    .catch(() => {});
}

function showInterstitialAd() {
  const cooldownMs = 90000;
  const now = Date.now();
  if (!sdkReady || !ysdk?.adv?.showFullscreenAdv) return Promise.resolve();
  if (now - lastAdTime < cooldownMs) return Promise.resolve();

  return new Promise((resolve) => {
    ysdk.adv.showFullscreenAdv({
      callbacks: {
        onOpen: () => {
          setPauseState(true);
        },
        onClose: () => {
          lastAdTime = Date.now();
          setPauseState(false);
          resolve();
        },
        onError: () => {
          resolve();
        }
      }
    });
  });
}

function showRewardedAd() {
  if (!sdkReady || !ysdk?.adv?.showRewardedVideo || rewardUsed) return;
  ysdk.adv.showRewardedVideo({
    callbacks: {
      onOpen: () => {
        setPauseState(true);
      },
      onRewarded: () => {
        rewardUsed = true;
        applyStatChanges({ trust: 5, fear: -5, health: 2 });
        updateRewardButtonState();
      },
      onClose: () => {
        setPauseState(true);
      },
      onError: () => {
        setPauseState(true);
      }
    }
  });
}

function openMenu() {
  const save = loadSave();
  if (npcTypeSelect) npcTypeSelect.value = "random";
  if (npcNameInput) npcNameInput.value = "";
  if (dispatcherNameInput) dispatcherNameInput.value = "";
  if (save) {
    btnContinue.disabled = false;
    btnReset.disabled = false;
    continueHint.classList.remove("hidden");
    continueHint.textContent = `Продолжить с ${formatTime(save.timeLeft)}?`;
  } else {
    btnContinue.disabled = true;
    btnReset.disabled = true;
    continueHint.classList.add("hidden");
  }
  menu.classList.remove("hidden");

  if (sdkReady && ysdk?.features?.LoadingAPI && !loadingReadySent) {
    ysdk.features.LoadingAPI.ready();
    loadingReadySent = true;
  }
}

window.addEventListener("beforeunload", () => {
  if (!gameEnded) saveGame();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && !gameEnded) saveGame();
});

function buildBeats(person, name) {
  const list = [];
  if (person.id === "courier") {
    return buildCourierBeats(person, name);
  }
  if (person.id === "elder") {
    return buildElderBeats(person, name);
  }
  if (person.id === "parent") {
    return buildParentBeats(person, name);
  }
  if (person.id === "student") {
    return buildStudentBeats(person, name);
  }
  return buildEngineerBeats(person, name);
}

function buildCourierBeats(person, name) {
  const list = [];
  const intro = [
    `Темно... Я ничего не вижу. Ты меня слышишь?`,
    `Я ${person.label}, везу заказ. Лифт дёрнулся!`,
    `Клиент ждёт у двери. Мне нельзя задерживаться.`,
    `Слышу металлическое дыхание за стеной.`,
    `Свет моргнул и погас, капец.`,
    `Нажал кнопку вызова — тишина.`,
    `Сердце колотится.`,
    `Кабина скрипит и чуть просела.`,
    `Голоса снаружи — они там?`,
    `Телефон на 41%.`
  ];
  intro.forEach((text, idx) => list.push(makeBeat({ text, topic: introTopic(idx), shake: idx === 1 || idx === 7, panic: idx === 1 || idx === 6 })));

  list.push(...buildDynamicBlock(name, person, "courier"));
  return list.slice(0, TARGET_BEATS);
}

function buildElderBeats(person, name) {
  const list = [];
  const intro = [
    `Сынок... Я ничего не вижу. Ты меня слышишь?`,
    `Я ${person.label}, поднимался к врачу. Лифт дёрнулся!`,
    `У меня лекарства в сумке, мне тревожно.`,
    `Слышу, как кто-то дышит за стеной.`,
    `Свет погас.`,
    `Кнопка вызова не отвечает.`,
    `Сердце колотится, руки дрожат.`,
    `Кабина скрипит.`,
    `Голоса снаружи — это ко мне?`,
    `Телефон почти не светит.`
  ];
  intro.forEach((text, idx) => list.push(makeBeat({ text, topic: introTopic(idx), shake: idx === 1 || idx === 7, panic: idx === 6 })));

  list.push(...buildDynamicBlock(name, person, "elder"));
  return list.slice(0, TARGET_BEATS);
}

function buildParentBeats(person, name) {
  const list = [];
  const intro = [
    `Темно... Я ничего не вижу. Ты меня слышишь?`,
    `Я ${person.label}. Дома ребёнок, лифт дёрнулся!`,
    `Я должен быть дома через 20 минут.`,
    `Слышу дыхание за стенкой.`,
    `Свет погас.`,
    `Кнопка вызова не сработала.`,
    `У меня паника, сердце колотится.`,
    `Кабина скрипит, как будто вниз тянет.`,
    `Снаружи голоса — они уже тут?`,
    `Телефон садится.`
  ];
  intro.forEach((text, idx) => list.push(makeBeat({ text, topic: introTopic(idx), shake: idx === 1 || idx === 7, panic: idx === 6 })));

  list.push(...buildDynamicBlock(name, person, "parent"));
  return list.slice(0, TARGET_BEATS);
}

function buildStudentBeats(person, name) {
  const list = [];
  const intro = [
    `Темно... Я ничего не вижу. Ты меня слышишь?`,
    `Я ${person.label}, ехал на пару. Лифт дёрнулся!`,
    `У меня сейчас зачёт, я опаздываю.`,
    `Слышу шорохи за стенкой.`,
    `Свет погас.`,
    `Кнопка вызова молчит.`,
    `Паника накрывает.`,
    `Кабина скрипит, будто едет.`,
    `Снаружи голоса — это спасатели?`,
    `Телефон на 37%.`
  ];
  intro.forEach((text, idx) => list.push(makeBeat({ text, topic: introTopic(idx), shake: idx === 1 || idx === 7, panic: idx === 6 })));

  list.push(...buildDynamicBlock(name, person, "student"));
  return list.slice(0, TARGET_BEATS);
}

function buildEngineerBeats(person, name) {
  const list = [];
  const intro = [
    `Темно... Я ничего не вижу. Ты меня слышишь?`,
    `Я ${person.label}, возвращался с объекта. Лифт дёрнулся!`,
    `Я слышал, как щёлкнуло реле.`,
    `Слышен странный шум за стенкой.`,
    `Свет погас.`,
    `Кнопка вызова не отвечает.`,
    `Пульс участился.`,
    `Кабина скрипит и чуть просела.`,
    `Голоса снаружи — это бригада?`,
    `Телефон на 43%.`
  ];
  intro.forEach((text, idx) => list.push(makeBeat({ text, topic: introTopic(idx), shake: idx === 1 || idx === 7, panic: idx === 6 })));

  list.push(...buildDynamicBlock(name, person, "engineer"));
  return list.slice(0, TARGET_BEATS);
}

function introTopic(idx) {
  const topics = ["intro", "shake", "family", "noise", "dark", "button", "panic", "shake", "voices", "battery"];
  return topics[idx] || "intro";
}

function buildDynamicBlock(name, person, mode) {
  const list = [];

  const sounds = ["металл", "провода", "вентиляция", "кабина", "трос", "замок", "скрежет", "щелчок", "гул"];
  const feelings = ["холод", "жар", "тремор", "слабость", "головокружение", "жажда", "давление в висках", "ком в горле"];
  const events = [
    "что-то щёлкнуло",
    "двери застонали",
    "слышен удар снизу",
    "кабина вибрирует",
    "тишина стала оглушающей",
    "кажется, трос натянут",
    "где-то клацнул замок",
    "затрещало над головой"
  ];

  const personal = {
    courier: [
      "Клиент пишет и звонит.",
      "Я держу пакет, руки дрожат.",
      "Мне нельзя испортить заказ."
    ],
    elder: [
      "У меня давление скачет.",
      "Я боюсь, что упаду.",
      "Мне нужно принять таблетки."
    ],
    parent: [
      "Я думаю о ребёнке.",
      "Я не могу его сейчас оставить.",
      "Он дома один."
    ],
    student: [
      "Я всё время опаздываю.",
      "Препод не простит.",
      "Я не хочу вылететь из универа."
    ],
    engineer: [
      "Похоже на отказ привода.",
      "Это старый лифт, я знаю такие.",
      "Датчики могли глючить."
    ]
  };

  const goalsBlock = [
    { text: "Я стою у двери. Что делать?", topic: "goal", goal: "corner" },
    { text: "Мне страшно, ноги дрожат.", topic: "goal", goal: "sit" },
    { text: "Дышать тяжело.", topic: "goal", goal: "breathe" },
    { text: "Телефон почти не светит.", topic: "goal", goal: "flash" },
    { text: "Слышно, как кто-то в шахте.", topic: "rescue" }
  ];

  for (let i = 0; i < 10; i++) {
    list.push(makeBeat({
      text: `Я слышу ${sounds[i % sounds.length]} — это нормально?`,
      topic: "noise"
    }));
    list.push(makeBeat({
      text: `Мне нехорошо, ощущаю ${feelings[i % feelings.length]}.`,
      topic: "health"
    }));
    list.push(makeBeat({
      text: `Сейчас ${events[i % events.length]}.`,
      topic: "event"
    }));
    list.push(makeBeat({
      text: personal[mode][i % personal[mode].length],
      topic: "family"
    }));
  }

  for (let i = 0; i < 6; i++) {
    const item = goalsBlock[i % goalsBlock.length];
    list.push(makeBeat(item));
  }

  const midCrisis = [
    { text: "Кажется пахнет дымом.", topic: "smoke", panic: true },
    { text: "Что если кабина сорвётся?", topic: "panic", panic: true },
    { text: "Связь пропадает. Ты здесь?", topic: "intro" },
    { text: "Слышу инструменты, но дверь не открывается.", topic: "rescue" },
    { text: "Я устал держаться.", topic: "health" }
  ];

  for (let i = 0; i < 10; i++) {
    list.push(makeBeat(midCrisis[i % midCrisis.length]));
  }

  const finalStretch = [
    { text: "Свет снова мигнул и пропал.", topic: "dark", panic: true },
    { text: "Мне кажется, дверь чуть сдвинулась.", topic: "door" },
    { text: "Слышно, как тросы скрипят сильнее.", topic: "shake", shake: true },
    { text: "Я очень хочу выйти. Скажи, что делать.", topic: "choice" },
    { text: "Я не чувствую рук.", topic: "health" },
    { text: "Снаружи шум. Они близко?", topic: "voices" }
  ];

  while (list.length < 40) {
    const item = finalStretch[list.length % finalStretch.length];
    list.push(makeBeat(item));
  }

  return list.slice(0, 40);
}

function makeBeat({ text, topic, shake = false, panic = false, goal = null }) {
  const base = {
    topic,
    text: (track, state) => {
      if (track === "panic") return `Мне страшно. ${text}`;
      return text;
    },
    options: buildOptions(topic),
    effects: buildEffects(topic, goal),
    followUps: buildFollowUps(topic),
    shake,
    panic,
    checkGoal: goal ? goal : null
  };
  return base;
}

function buildOptions(topic) {
  const map = {
    intro: {
      green: "Слышу. Я рядом, давай спокойно и по шагам.",
      blue: "Слышу. Сейчас фиксирую ситуацию.",
      red: "Говори чётко и без паники."
    },
    shake: {
      green: "Это нормальная вибрация. Стой спокойно и держись за поручень.",
      blue: "Фиксирую толчок. Бригада в пути.",
      red: "Не истери. Лифт не падает."
    },
    family: {
      green: "Понимаю. Сейчас главное — твоя безопасность.",
      blue: "Дай контакты, я передам сообщение.",
      red: "Сейчас не о семье. Делай, что скажу."
    },
    noise: {
      green: "Скрипы в шахте нормальны. Ты в безопасности.",
      blue: "Это механические звуки. Отмечаю.",
      red: "Не выдумывай. Это обычный шум."
    },
    dark: {
      green: "Включи фонарик. Я с тобой, дыши ровно.",
      blue: "Резерв может включиться. Жди сигналов.",
      red: "Терпеть. Свет — не главное."
    },
    button: {
      green: "Кнопка могла не сработать. Постучи и сядь у стены.",
      blue: "Сигнал есть. Ждём реакцию.",
      red: "Я знаю. Не трогай."
    },
    panic: {
      green: "Дыши вместе со мной: вдох-выдох. Считаем.",
      blue: "Паника понятна. Дыши ровнее и отвечай на вопросы.",
      red: "Прекрати. Ты мешаешь спасению."
    },
    voices: {
      green: "Да, бригада близко. Скоро откроют.",
      blue: "Слышу подтверждение. Работа идёт.",
      red: "Тихо. Не отвлекай."
    },
    battery: {
      green: "Включи режим экономии и фонарик по необходимости.",
      blue: "Оставь 30% на связь. Заряд важен.",
      red: "Не жалуйся."
    },
    health: {
      green: "Сядь, сделай медленный вдох. Береги силы.",
      blue: "Состояние отмечаю. Следи за дыханием.",
      red: "Соберись."
    },
    event: {
      green: "Окей, я фиксирую. Держись спокойно.",
      blue: "Записал. Ждём бригаду.",
      red: "Хватит описаний."
    },
    goal: {
      green: "Сядь и прижмись к стене. Это безопаснее.",
      blue: "Перейди в угол и стой ровно.",
      red: "Стой где стоишь."
    },
    smoke: {
      green: "Если пахнет дымом — отойди от дверей и дыши медленно.",
      blue: "Понял. Сообщаю бригаде.",
      red: "Преувеличиваешь."
    },
    rescue: {
      green: "Я слышу их тоже. Ты почти выбрался.",
      blue: "Работа идёт. Держись.",
      red: "Молчи и жди."
    },
    door: {
      green: "Не трогай дверь без команды. Я скажу, когда можно.",
      blue: "Проверь щель, но не тяни.",
      red: "Руки прочь от двери."
    },
    choice: {
      green: "Сейчас важны точные действия. Слушай меня.",
      blue: "Я даю инструкции, выполняй шаги.",
      red: "Делай, как скажу, или всё сорвёшь."
    }
  };

  return map[topic] || {
    green: "Я рядом. Дыши и делай спокойно.",
    blue: "Отмечаю. Продолжаем связь.",
    red: "Соберись."
  };
}

function buildEffects(topic, goal) {
  const base = {
    green: { trust: 6, fear: -6, health: 2 },
    blue: { trust: 2, fear: -2, health: 0 },
    red: { trust: -6, fear: 8, health: -2 }
  };

  if (topic === "panic" || topic === "smoke") {
    base.green.fear -= 4;
    base.red.fear += 6;
  }

  if (topic === "health") {
    base.green.health += 4;
    base.red.health -= 4;
  }

  if (goal) {
    base.green.goal = goal;
    base.blue.goal = goal;
  }

  return base;
}

function buildFollowUps(topic) {
  const map = {
    intro: {
      green: ["Спасибо, что отвечаешь.", "Хорошо, я держусь."],
      blue: ["Понял, жду инструкций.", "Хорошо, слушаю."],
      red: ["Ладно, только не кричи.", "Я стараюсь, мне страшно."]
    },
    shake: {
      green: ["Окей, держусь.", "Я стараюсь не двигаться."],
      blue: ["Принял, жду.", "Слышу тебя."],
      red: ["Не надо так.", "Мне тяжело от твоего тона."]
    },
    family: {
      green: ["Спасибо, мне важно это услышать.", "Да, я постараюсь успокоиться."],
      blue: ["Контакт дать могу.", "Хорошо, скажу номер."],
      red: ["Мне важно об этом.", "Почему ты так говоришь?"]
    },
    noise: {
      green: ["Чуть спокойнее стало.", "Окей, я слушаю тебя."],
      blue: ["Записал? Хорошо.", "Понял."],
      red: ["Я не выдумываю.", "Мне реально страшно."]
    },
    dark: {
      green: ["Фонарик включил.", "Спасибо, вижу немного."],
      blue: ["Жду резерв.", "Хорошо."],
      red: ["Мне все равно страшно.", "Темнота давит."]
    },
    button: {
      green: ["Хорошо, постучу.", "Сел у стены."],
      blue: ["Окей, жду.", "Понял."],
      red: ["Я просто хотел помочь.", "Ладно..."]
    },
    panic: {
      green: ["Дышу. Чуть легче.", "Спасибо, стараюсь."],
      blue: ["Понял. Считаю вдохи.", "Хорошо."],
      red: ["Мне не становится легче.", "Ты только хуже делаешь."]
    },
    voices: {
      green: ["Слышать это важно.", "Фух, спасибо."],
      blue: ["Жду.", "Понял."],
      red: ["Почему так грубо?", "Мне тяжело."]
    },
    battery: {
      green: ["Сделал, экономлю.", "Ок, включил режим."],
      blue: ["Понял.", "Хорошо."],
      red: ["Я просто сказал.", "Ладно..."]
    },
    health: {
      green: ["Я сел, стало чуть лучше.", "Дышу медленно."],
      blue: ["Стараюсь.", "Понял."],
      red: ["Мне плохо.", "Твои слова не помогают."]
    },
    event: {
      green: ["Спасибо, что фиксируешь.", "Хорошо."],
      blue: ["Понял.", "Ок."],
      red: ["Мне все равно страшно.", "Ты грубишь."]
    },
    goal: {
      green: ["Сел в угол.", "Сделал как сказал."],
      blue: ["Перешел в угол.", "Ок."],
      red: ["Не знаю, что делать.", "Ты мне не помогаешь."]
    },
    smoke: {
      green: ["Отошёл от дверей.", "Дышу медленнее."],
      blue: ["Хорошо, сообщи им.", "Понял."],
      red: ["Запах есть, мне страшно.", "Не похоже на выдумку."]
    },
    rescue: {
      green: ["Хорошо, держусь.", "Спасибо."],
      blue: ["Понял, жду.", "Ок."],
      red: ["Ладно...", "Мне тяжело."]
    },
    door: {
      green: ["Не трогаю.", "Жду команды."],
      blue: ["Проверил щель.", "Ок."],
      red: ["Я только посмотрел.", "Мне страшно стоять."]
    },
    choice: {
      green: ["Хорошо, слушаю.", "Ок, делаю."],
      blue: ["Понял.", "Давай дальше."],
      red: ["Не дави на меня.", "Ты пугаешь."]
    }
  };

  return map[topic] || {
    green: ["Хорошо.", "Спасибо."],
    blue: ["Понял.", "Ок."],
    red: ["Мне не легче.", "Ладно..."]
  };
}

function resolveFollowUp(beat, last, track) {
  if (!last || !beat.followUps) return "";
  const pool = beat.followUps[last];
  if (!pool || pool.length === 0) return "";
  const tone = track === "panic" ? "..." : "";
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return `${pick}${tone ? " " + tone : ""}`;
}

function buildReplyNote(beat, color) {
  if (!beat || !beat.topic) return "";
  const auto = "Я не успел ответить вовремя, поэтому ";

  const map = {
    intro: {
      green: "Хорошо, я держусь.",
      blue: "Понял, жду указаний.",
      red: "Ладно, говорю чётко."
    },
    shake: {
      green: "Я держусь за поручень и стараюсь не двигаться.",
      blue: "Я фиксирую, как ты сказал.",
      red: "Мне трудно от твоего тона, но держусь."
    },
    family: {
      green: "Спасибо, это помогает не сорваться.",
      blue: "Я готов дать контакты.",
      red: "Мне важно это, пожалуйста, без грубости."
    },
    noise: {
      green: "Чуть спокойнее, раз ты говоришь, что это нормально.",
      blue: "Хорошо, я просто сообщаю звуки.",
      red: "Я не выдумываю, мне реально страшно."
    },
    dark: {
      green: "Фонарик включил.",
      blue: "Жду резервное питание.",
      red: "Темнота давит, мне тяжело."
    },
    button: {
      green: "Постучал и сел у стены.",
      blue: "Сигнал понял, жду.",
      red: "Ладно, не трогаю."
    },
    panic: {
      green: "Дышу ровнее, как ты сказал.",
      blue: "Считаю вдохи.",
      red: "Я не могу успокоиться от такого тона."
    },
    voices: {
      green: "Хорошо, слышать это важно.",
      blue: "Понял, жду.",
      red: "Мне страшно, не дави."
    },
    battery: {
      green: "Включил экономию.",
      blue: "Оставляю заряд на связь.",
      red: "Ладно."
    },
    health: {
      green: "Я сел, дышу медленно.",
      blue: "Стараюсь держаться.",
      red: "Мне реально плохо."
    },
    event: {
      green: "Спасибо, что фиксируешь.",
      blue: "Понял.",
      red: "Мне не легче от такого ответа."
    },
    goal: {
      green: "Сделал, как ты сказал.",
      blue: "Я выполняю инструкцию.",
      red: "Я запутался от твоих слов."
    },
    smoke: {
      green: "Отошёл от дверей.",
      blue: "Сообщай им, пожалуйста.",
      red: "Запах есть, мне страшно."
    },
    rescue: {
      green: "Хорошо, держусь.",
      blue: "Понял, жду.",
      red: "Мне тяжело."
    },
    door: {
      green: "Не трогаю дверь.",
      blue: "Проверил щель.",
      red: "Я не знаю, что делать."
    },
    choice: {
      green: "Ок, слушаю тебя.",
      blue: "Понял.",
      red: "Не дави на меня."
    }
  };

  const byTopic = map[beat.topic] || map.intro;
  const note = byTopic[color] || "";
  return auto + note;
}

function inferIntent(beat, color) {
  const topic = beat.topic || "intro";
  if (color === "green") {
    if (topic === "panic" || topic === "health" || topic === "smoke") return "calm";
    if (topic === "goal" || topic === "door" || topic === "button") return "instruction";
    return "support";
  }
  if (color === "blue") {
    return "instruction";
  }
  return "pressure";
}

function buildIntentResponse(beat, intent) {
  if (!intent || !beat || !beat.topic) return "";
  const topic = beat.topic;
  const map = {
    calm: {
      panic: "Хорошо, дышу ровнее.",
      health: "Сел и стараюсь успокоиться.",
      smoke: "Отошёл от дверей и дышу медленно.",
      intro: "Я стараюсь держаться."
    },
    instruction: {
      goal: "Сделал, как ты сказал.",
      door: "Дверь не трогаю, жду команды.",
      button: "Перестал жать кнопку и сижу у стены.",
      dark: "Фонарик включил.",
      battery: "Включил экономию заряда.",
      voices: "Прислушиваюсь и жду.",
      noise: "Слушаю и не двигаюсь.",
      intro: "Понял, делаю по инструкции."
    },
    support: {
      family: "Спасибо, это помогает не сорваться.",
      intro: "Спасибо, что рядом.",
      voices: "Фух, это важно слышать."
    },
    pressure: {
      panic: "Мне тяжело от такого тона.",
      health: "Мне реально плохо.",
      intro: "Я стараюсь, но ты давишь.",
      noise: "Я не выдумываю."
    }
  };

  const byIntent = map[intent] || {};
  return byIntent[topic] || "";
}

function buildLinkLine(beat, choiceText) {
  if (!beat) return "";
  const t = (choiceText || "").toLowerCase();

  if (t.includes("объясн")) {
    if (state.fear > 60) return "Я сейчас не могу слушать, у меня паника.";
    return "Слушаю, объясняй.";
  }
  if (t.includes("дыш")) return "Дышу ровнее, стало чуть легче.";
  if (t.includes("фонар") || t.includes("свет")) return "Включил фонарик.";
  if (t.includes("угол") || t.includes("стен") || t.includes("сяд") || t.includes("сид")) {
    return "Я сел у стены, как ты сказал.";
  }
  if (t.includes("двер") && t.includes("не")) return "Дверь не трогаю.";
  if (t.includes("ждать") || t.includes("бригада")) return "Жду, как сказал.";
  if (t.includes("контакт") || t.includes("номер")) return "Могу дать номер.";
  if (t.includes("молчи") || t.includes("заткн") || t.includes("прекрат")) return "Мне тяжело от таких слов.";

  const intentLine = buildIntentResponse(beat, lastIntent);
  if (intentLine) return intentLine;
  if (lastReplyNote) return lastReplyNote;
  if (state.npcReaction) return buildNpcReactionLine(state.npcReaction);
  return "";
}

function maybeEnqueueBranch(color, beat) {
  if (!beat || state.injectedBeatData) return;
  const t = (lastChoiceText || "").toLowerCase();

  if (t.includes("объясн") && state.fear > 60) {
    state.injectedBeatData = {
      text: "Я не могу слушать сейчас. Меня трясёт.",
      topic: "panic",
      panic: true
    };
    return;
  }

  if (t.includes("объясн") && state.trust > 55) {
    state.injectedBeatData = {
      text: "Хорошо, говори. Я постараюсь понять.",
      topic: "intro"
    };
    return;
  }

  if (t.includes("дыш")) {
    state.injectedBeatData = {
      text: "Стало чуть легче. Я дышу ровнее.",
      topic: "panic"
    };
    return;
  }

  if (t.includes("угол") || t.includes("стен") || t.includes("сяд")) {
    state.injectedBeatData = {
      text: "Сел у стены, как сказал.",
      topic: "goal"
    };
  }
}

function computeNpcReaction(color) {
  const fearFactor = state.fear / 100;
  const trustFactor = state.trust / 100;

  if (color === "red") {
    if (fearFactor > 0.4) return "panic";
    return "resist";
  }

  if (color === "green") {
    if (trustFactor > 0.5) return "agree";
    return fearFactor > 0.6 ? "panic" : "soften";
  }

  if (color === "blue") {
    if (fearFactor > 0.7) return "panic";
    return trustFactor > 0.4 ? "agree" : "uncertain";
  }

  return "uncertain";
}

function buildNpcReactionLine(reaction) {
  const map = {
    agree: "Хорошо, я понял тебя.",
    soften: "Ладно, я попробую успокоиться.",
    uncertain: "Я пытаюсь слушать, но мне страшно.",
    resist: "Мне трудно принимать это сейчас.",
    panic: "Я в панике и плохо слышу тебя."
  };
  return map[reaction] || "";
}

function applyNpcToneToOptions(base, reaction) {
  if (!base || typeof base !== "object") return base;
  const tone = reaction || "uncertain";

  const overlays = {
    agree: {
      green: "Хорошо. Давай дальше по шагам.",
      blue: "Слушай внимательно, я объясню.",
      red: "Соберись и выполняй."
    },
    soften: {
      green: "Дышим вместе, спокойно.",
      blue: "Скажи, что ты видишь.",
      red: "Не срывайся."
    },
    uncertain: {
      green: "Я объясню, но медленно.",
      blue: "Коротко: действуй по инструкции.",
      red: "Не отвлекайся."
    },
    resist: {
      green: "Слушай, я рядом, не оставлю.",
      blue: "Давай без споров, действуй.",
      red: "Прекрати, слушай меня."
    },
    panic: {
      green: "Сначала успокоим дыхание.",
      blue: "Считаем вдохи, потом инструкции.",
      red: "Соберись немедленно."
    }
  };

  const overlay = overlays[tone];
  if (!overlay) return base;

  return {
    green: `${overlay.green} ${base.green}`,
    blue: `${overlay.blue} ${base.blue}`,
    red: `${overlay.red} ${base.red}`
  };
}

initYandexSDK();
updateOrientationOverlay();
openMenu();
