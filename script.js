'use strict';

const timerForm = document.getElementById('timer-form');
const hoursInput = document.getElementById('hours');
const minutesInput = document.getElementById('minutes');
const secondsInput = document.getElementById('seconds');
const timerList = document.getElementById('timer-list');
const emptyState = document.getElementById('empty-state');
const formMessage = document.getElementById('form-message');

// Each timer keeps its own interval so timers can run independently.
const timers = new Map();
let nextTimerId = 1;
let audioContext = null;

function getAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioContext) {
    audioContext = new AudioContextClass();
  }
  return audioContext;
}

function prepareAudio() {
  const context = getAudioContext();
  if (context && context.state === 'suspended') {
    // Called after a user gesture to allow the later timer alert to play.
    context.resume().catch(() => {});
  }
}

function playAlert() {
  const context = getAudioContext();
  if (!context) return;

  const playTone = () => {
    const startAt = context.currentTime;
    [0, 0.24, 0.48].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, startAt + offset);
      gain.gain.setValueAtTime(0.0001, startAt + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, startAt + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + offset + 0.17);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt + offset);
      oscillator.stop(startAt + offset + 0.18);
    });
  };

  if (context.state === 'suspended') {
    context.resume().then(playTone).catch(() => {});
  } else {
    playTone();
  }
}

function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, totalSeconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, '0'));
}

function createTimeDisplay(parts) {
  const display = document.createElement('div');
  display.className = 'timer-count';
  display.setAttribute('aria-label', `${parts[0]} hours, ${parts[1]} minutes, ${parts[2]} seconds remaining`);

  parts.forEach((part, index) => {
    const segment = document.createElement('span');
    segment.textContent = part;
    display.appendChild(segment);

    if (index < 2) {
      const separator = document.createElement('span');
      separator.textContent = ':';
      separator.setAttribute('aria-hidden', 'true');
      display.appendChild(separator);
    }
  });

  return display;
}

function renderTimers() {
  timerList.replaceChildren();
  emptyState.hidden = timers.size > 0;

  timers.forEach((timer) => {
    if (timer.status === 'finished') {
      const card = document.createElement('article');
      card.className = 'timer-finished';
      card.setAttribute('aria-label', 'Timer is up');

      const message = document.createElement('span');
      message.className = 'finished-message';
      message.textContent = 'Timer Is Up !';

      const stopButton = document.createElement('button');
      stopButton.className = 'button button-stop';
      stopButton.type = 'button';
      stopButton.textContent = 'Stop';
      stopButton.setAttribute('aria-label', 'Stop alert and remove finished timer');
      stopButton.addEventListener('click', () => removeTimer(timer.id));

      card.append(message, stopButton);
      timerList.appendChild(card);
      return;
    }

    const card = document.createElement('article');
    card.className = 'timer-card';

    const label = document.createElement('span');
    label.className = 'timer-label';
    label.textContent = 'Time Left :';

    const timeDisplay = createTimeDisplay(formatTime(timer.remainingSeconds));

    const deleteButton = document.createElement('button');
    deleteButton.className = 'button button-delete';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete';
    deleteButton.setAttribute('aria-label', 'Stop timer');
    deleteButton.addEventListener('click', () => removeTimer(timer.id));

    card.append(label, timeDisplay, deleteButton);
    timerList.appendChild(card);
  });
}

function finishTimer(timer) {
  if (timer.status !== 'running') return;

  window.clearInterval(timer.intervalId);
  timer.intervalId = null;
  timer.remainingSeconds = 0;
  timer.status = 'finished';
  renderTimers();
  playAlert();
}

function tickTimer(timerId) {
  const timer = timers.get(timerId);
  if (!timer || timer.status !== 'running') return;

  // Use the end timestamp instead of subtracting one to avoid clock drift.
  timer.remainingSeconds = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));

  if (timer.remainingSeconds <= 0) {
    finishTimer(timer);
  } else {
    renderTimers();
  }
}

function startTimer(totalSeconds) {
  const id = nextTimerId++;
  const timer = {
    id,
    remainingSeconds: totalSeconds,
    endsAt: Date.now() + totalSeconds * 1000,
    status: 'running',
    intervalId: null
  };

  timers.set(id, timer);
  timer.intervalId = window.setInterval(() => tickTimer(id), 250);
  renderTimers();
}

function removeTimer(timerId) {
  const timer = timers.get(timerId);
  if (!timer) return;

  if (timer.intervalId !== null) {
    window.clearInterval(timer.intervalId);
  }
  timers.delete(timerId);
  renderTimers();
}

function readInput(input, maximum, fieldName) {
  const rawValue = input.value.trim();
  if (rawValue === '') return 0;

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < 0 || value > maximum) {
    throw new Error(`${fieldName} must be a whole number between 0 and ${maximum}.`);
  }
  return value;
}

timerForm.addEventListener('submit', (event) => {
  event.preventDefault();
  formMessage.textContent = '';

  try {
    const hours = readInput(hoursInput, 99, 'Hours');
    const minutes = readInput(minutesInput, 59, 'Minutes');
    const seconds = readInput(secondsInput, 59, 'Seconds');
    const totalSeconds = hours * 3600 + minutes * 60 + seconds;

    if (totalSeconds === 0) {
      throw new Error('Please enter a time greater than 00:00:00.');
    }

    prepareAudio();
    startTimer(totalSeconds);
    timerForm.reset();
    hoursInput.focus();
  } catch (error) {
    formMessage.textContent = error.message;
  }
});

// Keep pasted or typed values within the displayed ranges.
[[hoursInput, 99], [minutesInput, 59], [secondsInput, 59]].forEach(([input, maximum]) => {
  input.addEventListener('input', () => {
    if (input.value.length > 2) input.value = input.value.slice(0, 2);
    if (input.value !== '' && Number(input.value) > maximum) {
      input.value = String(maximum);
    }
    formMessage.textContent = '';
  });
});

renderTimers();
