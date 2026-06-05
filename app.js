/**
 * AuraFocus — Main Application Script
 * Featuring:
 * 1. Web Audio API Procedural Sound Synthesis (Binaural, Rain, Campfire)
 * 2. SVG Circular Pomodoro Timer State Machine
 * 3. LocalStorage-backed Task List
 * 4. Canvas-based Real-time Waveform Audio Visualizer
 */

// --- Global UI State ---
const state = {
    timer: {
        mode: 'focus', // focus, short, long
        timeLeft: 25 * 60,
        totalDuration: 25 * 60,
        timerId: null,
        isRunning: false,
        sessionsCompleted: 0
    },
    audio: {
        ctx: null,
        masterGain: null,
        analyser: null,
        sources: {
            binaural: { active: false, gain: null, node: null, sliderId: 'slider-binaural' },
            rain: { active: false, gain: null, node: null, sliderId: 'slider-rain' },
            campfire: { active: false, gain: null, node: null, sliderId: 'slider-campfire' }
        },
        visualizerActive: false
    },
    tasks: []
};

// --- Constant Durations (in seconds) ---
const DURATIONS = {
    focus: 25 * 60,
    short: 5 * 60,
    long: 15 * 60
};

// --- DOM Elements ---
const DOM = {
    timeDisplay: document.getElementById('timer-time-display'),
    statusText: document.getElementById('timer-status-text'),
    progressRing: document.getElementById('timer-progress'),
    btnPlayPause: document.getElementById('btn-play-pause'),
    btnReset: document.getElementById('btn-reset'),
    btnSkip: document.getElementById('btn-skip'),
    modeBtns: document.querySelectorAll('.mode-btn'),
    sessionCountLabel: document.getElementById('session-count-label'),
    
    // Audio elements
    playToggles: document.querySelectorAll('.play-toggle'),
    volumeSliders: document.querySelectorAll('.volume-slider'),
    canvas: document.getElementById('visualizer-canvas'),
    canvasOverlay: document.querySelector('.visualizer-overlay'),
    currentTimeDisplay: document.getElementById('current-time-display'),

    // Task elements
    taskForm: document.getElementById('task-form'),
    taskInput: document.getElementById('task-input'),
    taskList: document.getElementById('task-list'),
    taskStatsText: document.getElementById('task-stats-text')
};

// ==========================================
// 1. Time / Clock Header Updates
// ==========================================
function updateClock() {
    const now = new Date();
    const hrs = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    DOM.currentTimeDisplay.textContent = `${hrs}:${mins}:${secs}`;
}
setInterval(updateClock, 1000);
updateClock();


// ==========================================
// 2. Audio Engine Setup & Synthesizers
// ==========================================
function initAudio() {
    if (state.audio.ctx) return;

    // Create AudioContext
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    state.audio.ctx = new AudioContextClass();
    
    // Master Gain for volume output
    state.audio.masterGain = state.audio.ctx.createGain();
    state.audio.masterGain.gain.setValueAtTime(0.8, state.audio.ctx.currentTime);
    
    // Analyser Node for canvas visualization
    state.audio.analyser = state.audio.ctx.createAnalyser();
    state.audio.analyser.fftSize = 256;
    
    // Connection: Sources -> Master Gain -> Analyser -> Destination
    state.audio.masterGain.connect(state.audio.analyser);
    state.audio.analyser.connect(state.audio.ctx.destination);

    // Initialize individual volumes and nodes
    Object.keys(state.audio.sources).forEach(key => {
        const source = state.audio.sources[key];
        source.gain = state.audio.ctx.createGain();
        // Set initial volume from DOM sliders
        const sliderVal = document.getElementById(source.sliderId).value;
        source.gain.gain.setValueAtTime(sliderVal / 100, state.audio.ctx.currentTime);
        source.gain.connect(state.audio.masterGain);
    });

    startVisualizer();
}

/**
 * Generates an AudioBuffer containing White Noise
 */
function createWhiteNoiseBuffer() {
    const bufferSize = state.audio.ctx.sampleRate * 2; // 2 seconds loop
    const buffer = state.audio.ctx.createBuffer(1, bufferSize, state.audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
    }
    return buffer;
}

/**
 * Generates an AudioBuffer containing Pink Noise (deeper, 1/f spectral density)
 */
function createPinkNoiseBuffer() {
    const bufferSize = state.audio.ctx.sampleRate * 2;
    const buffer = state.audio.ctx.createBuffer(1, bufferSize, state.audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    
    let b0, b1, b2, b3, b4, b5, b6;
    b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0;
    
    for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Paul Kellet's refined method for pinking filter
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        
        data[i] = pink * 0.11; // Gain normalization
    }
    return buffer;
}

/**
 * SYNTH 1: Binaural Focus Beats
 * Produces left oscillator at 200Hz, right oscillator at 210Hz
 * The 10Hz difference generates Alpha brainwaves to trigger focus.
 */
function startBinauralBeats() {
    const ctx = state.audio.ctx;
    const destGain = state.audio.sources.binaural.gain;
    
    // Create oscillators
    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    
    oscL.type = 'sine';
    oscL.frequency.setValueAtTime(200, ctx.currentTime); // Left frequency
    
    oscR.type = 'sine';
    oscR.frequency.setValueAtTime(210, ctx.currentTime); // Right frequency (+10Hz difference)

    // Create channel merger to split left and right audio
    const merger = ctx.createChannelMerger(2);
    
    // Connect oscillators to merger channels
    oscL.connect(merger, 0, 0); // oscL -> Merger Channel 0 (Left)
    oscR.connect(merger, 0, 1); // oscR -> Merger Channel 1 (Right)
    
    merger.connect(destGain);
    
    oscL.start();
    oscR.start();
    
    return {
        stop: () => {
            try { oscL.stop(); oscR.stop(); } catch(e) {}
        }
    };
}

/**
 * SYNTH 2: Deep Rainstorm
 * Loops white noise through a custom Bandpass filter and adds
 * randomized low-frequency volume swells (wind/sheets of rain).
 */
function startRainstorm() {
    const ctx = state.audio.ctx;
    const destGain = state.audio.sources.rain.gain;

    // Noise Source
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createWhiteNoiseBuffer();
    noiseSource.loop = true;

    // Rain filter (lowpass + bandpass mix)
    const filter = ctx.createBiquadFilter();
    filter.type = 'peaking';
    filter.frequency.setValueAtTime(700, ctx.currentTime);
    filter.Q.setValueAtTime(1.0, ctx.currentTime);
    filter.gain.setValueAtTime(3.0, ctx.currentTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(2200, ctx.currentTime);

    // Create an LFO (Low Frequency Oscillator) to modulate volume, simulating rain gusts
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.08, ctx.currentTime); // Very slow swell

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.15, ctx.currentTime); // Swell amount

    const swellGain = ctx.createGain();
    swellGain.gain.setValueAtTime(0.8, ctx.currentTime);

    // LFO controls swell volume
    lfo.connect(lfoGain);
    lfoGain.connect(swellGain.gain);

    // Audio node chain
    noiseSource.connect(filter);
    filter.connect(lowpass);
    lowpass.connect(swellGain);
    swellGain.connect(destGain);

    noiseSource.start();
    lfo.start();

    // Spawn additional random raindrop patters (tiny highpass filtered ticks)
    let dropTimerId = null;
    function scheduleRaindrops() {
        if (!state.audio.sources.rain.active) return;
        
        // Spawn a raindrop pop
        const dropOsc = ctx.createOscillator();
        const dropGain = ctx.createGain();
        const dropFilter = ctx.createBiquadFilter();

        dropOsc.type = 'sine';
        dropOsc.frequency.setValueAtTime(800 + Math.random() * 1000, ctx.currentTime);
        
        dropFilter.type = 'highpass';
        dropFilter.frequency.setValueAtTime(1500, ctx.currentTime);

        dropGain.gain.setValueAtTime(0.005 + Math.random() * 0.012, ctx.currentTime);
        dropGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.04);

        dropOsc.connect(dropFilter);
        dropFilter.connect(dropGain);
        dropGain.connect(destGain);

        dropOsc.start();
        dropOsc.stop(ctx.currentTime + 0.05);

        // Schedule next drop with randomized timing
        const delay = 40 + Math.random() * 120;
        dropTimerId = setTimeout(scheduleRaindrops, delay);
    }
    scheduleRaindrops();

    return {
        stop: () => {
            try { noiseSource.stop(); lfo.stop(); } catch(e) {}
            if (dropTimerId) clearTimeout(dropTimerId);
        }
    };
}

/**
 * SYNTH 3: Campfire Crackle
 * Utilizes Pink Noise for the deep crackle/rumble, coupled with
 * random wood popping sounds synthesized using envelope-controlled oscillators.
 */
function startCampfire() {
    const ctx = state.audio.ctx;
    const destGain = state.audio.sources.campfire.gain;

    // Pink Noise Rumble
    const rumbleSource = ctx.createBufferSource();
    rumbleSource.buffer = createPinkNoiseBuffer();
    rumbleSource.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(350, ctx.currentTime); // Keep only low frequencies for warm logs

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.75, ctx.currentTime);

    // Slowly modulate the rumble to simulate flames moving
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.15, ctx.currentTime);
    
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.18, ctx.currentTime);

    lfo.connect(lfoGain);
    lfoGain.connect(rumbleGain.gain);

    rumbleSource.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(destGain);

    rumbleSource.start();
    lfo.start();

    // Wood crackle generator scheduling
    let popTimerId = null;
    function scheduleCrackle() {
        if (!state.audio.sources.campfire.active) return;

        // Sound of a snap: highpass noise + high freq sine click
        const crackleSource = ctx.createBufferSource();
        crackleSource.buffer = createWhiteNoiseBuffer();

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2200 + Math.random() * 1500, ctx.currentTime);
        filter.Q.setValueAtTime(3.0, ctx.currentTime);

        const gainNode = ctx.createGain();
        const isLoudPop = Math.random() > 0.88; // occasional loud wood burst
        const peakGain = isLoudPop ? 0.07 + Math.random() * 0.08 : 0.015 + Math.random() * 0.025;
        const duration = isLoudPop ? 0.02 + Math.random() * 0.04 : 0.005 + Math.random() * 0.01;

        gainNode.gain.setValueAtTime(peakGain, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

        crackleSource.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(destGain);

        crackleSource.start();
        crackleSource.stop(ctx.currentTime + duration + 0.01);

        // Schedule next crackle pop
        const delay = 60 + Math.random() * 450;
        popTimerId = setTimeout(scheduleCrackle, delay);
    }
    scheduleCrackle();

    return {
        stop: () => {
            try { rumbleSource.stop(); lfo.stop(); } catch(e) {}
            if (popTimerId) clearTimeout(popTimerId);
        }
    };
}

/**
 * Play a gentle Zen Chime to signify session completion (Triad C5 - E5 - G5)
 */
function playCompletionChime() {
    if (!state.audio.ctx) initAudio();
    const ctx = state.audio.ctx;
    
    // Ensure Context is running
    if (ctx.state === 'suspended') {
        ctx.resume();
    }

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    const delayBetween = 0.15;

    notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * delayBetween);
        
        gainNode.gain.setValueAtTime(0, ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.15, ctx.currentTime + idx * delayBetween + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * delayBetween + 1.2);
        
        osc.connect(gainNode);
        gainNode.connect(state.audio.masterGain);
        
        osc.start(ctx.currentTime + idx * delayBetween);
        osc.stop(ctx.currentTime + idx * delayBetween + 1.3);
    });
}


// ==========================================
// 3. Audio UI Event Handlers
// ==========================================
DOM.playToggles.forEach(btn => {
    btn.addEventListener('click', () => {
        const soundKey = btn.getAttribute('data-sound');
        const source = state.audio.sources[soundKey];
        const row = document.getElementById(`row-${soundKey}`);
        const slider = document.getElementById(source.sliderId);

        // Resume AudioContext if suspended (browser security)
        initAudio();
        if (state.audio.ctx.state === 'suspended') {
            state.audio.ctx.resume();
        }

        if (source.active) {
            // Stop sound
            source.active = false;
            source.node.stop();
            source.node = null;
            row.classList.remove('playing');
            btn.querySelector('.play-icon').classList.remove('hidden');
            btn.querySelector('.pause-icon').classList.add('hidden');
            slider.disabled = true;
        } else {
            // Start sound
            source.active = true;
            if (soundKey === 'binaural') source.node = startBinauralBeats();
            else if (soundKey === 'rain') source.node = startRainstorm();
            else if (soundKey === 'campfire') source.node = startCampfire();

            row.classList.add('playing');
            btn.querySelector('.play-icon').classList.add('hidden');
            btn.querySelector('.pause-icon').classList.remove('hidden');
            slider.disabled = false;
        }

        updateVisualizerState();
    });
});

DOM.volumeSliders.forEach(slider => {
    slider.addEventListener('input', (e) => {
        const soundKey = e.target.id.replace('slider-', '');
        const source = state.audio.sources[soundKey];
        const volume = e.target.value / 100;
        
        if (source.gain) {
            source.gain.gain.setValueAtTime(volume, state.audio.ctx.currentTime);
        }
    });
});

function updateVisualizerState() {
    const anyActive = Object.values(state.audio.sources).some(src => src.active);
    if (anyActive) {
        state.audio.visualizerActive = true;
        DOM.canvasOverlay.style.opacity = '0';
    } else {
        state.audio.visualizerActive = false;
        DOM.canvasOverlay.style.opacity = '1';
    }
}


// ==========================================
// 4. Real-time Canvas Wave Visualizer
// ==========================================
function startVisualizer() {
    const canvasCtx = DOM.canvas.getContext('2d');
    const analyser = state.audio.analyser;
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    
    // Fit canvas resolution to screen size
    function resizeCanvas() {
        DOM.canvas.width = DOM.canvas.clientWidth * window.devicePixelRatio;
        DOM.canvas.height = DOM.canvas.clientHeight * window.devicePixelRatio;
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    function draw() {
        requestAnimationFrame(draw);
        
        const width = DOM.canvas.width;
        const height = DOM.canvas.height;
        
        canvasCtx.clearRect(0, 0, width, height);

        // Fetch waveform data
        analyser.getByteTimeDomainData(dataArray);

        if (!state.audio.visualizerActive) {
            // Render resting line
            canvasCtx.beginPath();
            canvasCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            canvasCtx.lineWidth = 2 * window.devicePixelRatio;
            canvasCtx.moveTo(0, height / 2);
            canvasCtx.lineTo(width, height / 2);
            canvasCtx.stroke();
            return;
        }

        // Draw waveform path
        canvasCtx.beginPath();
        canvasCtx.lineWidth = 3 * window.devicePixelRatio;
        
        // Gradient color for visualizer line
        const gradient = canvasCtx.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, '#6366f1'); // Indigo
        gradient.addColorStop(0.5, '#06b6d4'); // Cyan
        gradient.addColorStop(1, '#6366f1');
        canvasCtx.strokeStyle = gradient;

        const sliceWidth = width / bufferLength;
        let x = 0;

        for (let i = 0; i < bufferLength; i++) {
            const v = dataArray[i] / 128.0; // Normalized -1.0 to 1.0
            const y = (v * height) / 2;

            if (i === 0) {
                canvasCtx.moveTo(x, y);
            } else {
                // Smooth line using quadratic curve handles
                const prevX = x - sliceWidth;
                const prevV = dataArray[i-1] / 128.0;
                const prevY = (prevV * height) / 2;
                const xc = (prevX + x) / 2;
                const yc = (prevY + y) / 2;
                canvasCtx.quadraticCurveTo(prevX, prevY, xc, yc);
            }
            x += sliceWidth;
        }
        
        canvasCtx.lineTo(width, height / 2);
        canvasCtx.stroke();
    }
    
    draw();
}


// ==========================================
// 5. Zen Pomodoro Timer Logic
// ==========================================
function updateTimerDisplay() {
    const mins = Math.floor(state.timer.timeLeft / 60);
    const secs = state.timer.timeLeft % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    
    DOM.timeDisplay.textContent = formatted;
    
    // Update SVG Circular Ring Progress
    const ratio = state.timer.timeLeft / state.timer.totalDuration;
    // Stroke-dasharray is ~615.75
    const offset = 615.75 * (1 - ratio);
    DOM.progressRing.style.strokeDashoffset = offset;
    
    // Set circle stroke color depending on mode
    if (state.timer.mode === 'focus') {
        DOM.progressRing.style.stroke = 'var(--accent-indigo)';
    } else if (state.timer.mode === 'short') {
        DOM.progressRing.style.stroke = 'var(--accent-cyan)';
    } else {
        DOM.progressRing.style.stroke = 'var(--accent-amber)';
    }

    // Update Browser Tab Title
    const prefix = state.timer.mode === 'focus' ? 'Focus' : 'Break';
    document.title = `[${formatted}] ${prefix} | AuraFocus`;
}

function selectMode(modeName) {
    // Stop running interval
    clearInterval(state.timer.timerId);
    state.timer.isRunning = false;
    
    state.timer.mode = modeName;
    state.timer.totalDuration = DURATIONS[modeName];
    state.timer.timeLeft = DURATIONS[modeName];
    
    // Update Mode Buttons classes
    DOM.modeBtns.forEach(btn => {
        if (btn.getAttribute('data-mode') === modeName) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    // Update status labels
    if (modeName === 'focus') {
        DOM.statusText.textContent = 'Ready to flow';
    } else {
        DOM.statusText.textContent = 'Relax and recharge';
    }

    // Reset icons on play button
    DOM.btnPlayPause.querySelector('.play-icon').classList.remove('hidden');
    DOM.btnPlayPause.querySelector('.pause-icon').classList.add('hidden');

    updateTimerDisplay();
}

function handleTimerTick() {
    if (state.timer.timeLeft > 0) {
        state.timer.timeLeft--;
        updateTimerDisplay();
    } else {
        // Complete current session
        clearInterval(state.timer.timerId);
        state.timer.isRunning = false;
        
        playCompletionChime();

        if (state.timer.mode === 'focus') {
            state.timer.sessionsCompleted++;
            DOM.sessionCountLabel.textContent = `Completed sessions: ${state.timer.sessionsCompleted}`;
            // Auto switch to short break or long break (every 4 sessions)
            if (state.timer.sessionsCompleted % 4 === 0) {
                selectMode('long');
            } else {
                selectMode('short');
            }
        } else {
            selectMode('focus');
        }
        
        // Notify user via browser alert
        setTimeout(() => {
            alert(state.timer.mode === 'focus' ? 'Break ended! Time to focus.' : 'Focus session completed! Great job.');
        }, 100);
    }
}

DOM.btnPlayPause.addEventListener('click', () => {
    // Resume AudioContext on first touch
    initAudio();
    if (state.audio.ctx && state.audio.ctx.state === 'suspended') {
        state.audio.ctx.resume();
    }

    if (state.timer.isRunning) {
        // Pause
        clearInterval(state.timer.timerId);
        state.timer.isRunning = false;
        DOM.btnPlayPause.querySelector('.play-icon').classList.remove('hidden');
        DOM.btnPlayPause.querySelector('.pause-icon').classList.add('hidden');
        DOM.statusText.textContent = 'Paused';
    } else {
        // Play
        state.timer.isRunning = true;
        DOM.btnPlayPause.querySelector('.play-icon').classList.add('hidden');
        DOM.btnPlayPause.querySelector('.pause-icon').classList.remove('hidden');
        DOM.statusText.textContent = state.timer.mode === 'focus' ? 'Deep Flowing...' : 'Resting...';
        state.timer.timerId = setInterval(handleTimerTick, 1000);
    }
});

DOM.btnReset.addEventListener('click', () => {
    selectMode(state.timer.mode);
});

DOM.btnSkip.addEventListener('click', () => {
    if (confirm('Skip this session?')) {
        if (state.timer.mode === 'focus') {
            selectMode('short');
        } else {
            selectMode('focus');
        }
    }
});

DOM.modeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        const mode = e.target.getAttribute('data-mode');
        selectMode(mode);
    });
});


// ==========================================
// 6. Flow Tasks Board State Management
// ==========================================
function loadTasks() {
    const raw = localStorage.getItem('aurafocus_tasks');
    if (raw) {
        try {
            state.tasks = JSON.parse(raw);
        } catch (e) {
            state.tasks = [];
        }
    } else {
        // Demo default tasks
        state.tasks = [
            { id: 1, text: 'Review project files', completed: true },
            { id: 2, text: 'Configure ambient volume levels', completed: false },
            { id: 3, text: 'Complete first pomodoro sprint', completed: false }
        ];
    }
    renderTasks();
}

function saveTasks() {
    localStorage.setItem('aurafocus_tasks', JSON.stringify(state.tasks));
    renderTasks();
}

function renderTasks() {
    DOM.taskList.innerHTML = '';
    
    let activeCount = 0;
    
    state.tasks.forEach(task => {
        if (!task.completed) activeCount++;

        const li = document.createElement('li');
        li.className = `task-item ${task.completed ? 'completed' : ''}`;
        
        li.innerHTML = `
            <div class="task-checkbox-container" data-id="${task.id}">
                <div class="task-checkbox-btn">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                </div>
                <span class="task-text">${escapeHtml(task.text)}</span>
            </div>
            <button class="task-delete-btn" data-id="${task.id}" aria-label="Delete task">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
        `;
        
        DOM.taskList.appendChild(li);
    });

    DOM.taskStatsText.textContent = `${activeCount} active task${activeCount === 1 ? '' : 's'}`;

    // Rebind task list clicks
    document.querySelectorAll('.task-checkbox-container').forEach(item => {
        item.addEventListener('click', (e) => {
            const id = parseInt(item.getAttribute('data-id'));
            toggleTask(id);
        });
    });

    document.querySelectorAll('.task-delete-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = parseInt(btn.getAttribute('data-id'));
            deleteTask(id);
        });
    });
}

function addTask(text) {
    const newTask = {
        id: Date.now(),
        text: text.trim(),
        completed: false
    };
    state.tasks.push(newTask);
    saveTasks();
}

function toggleTask(id) {
    state.tasks = state.tasks.map(task => {
        if (task.id === id) {
            return { ...task, completed: !task.completed };
        }
        return task;
    });
    saveTasks();
}

function deleteTask(id) {
    state.tasks = state.tasks.filter(task => task.id !== id);
    saveTasks();
}

DOM.taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = DOM.taskInput.value;
    if (text.trim()) {
        addTask(text);
        DOM.taskInput.value = '';
    }
});

function escapeHtml(text) {
    const div = document.createElement('div');
    div.innerText = text;
    return div.innerHTML;
}


// ==========================================
// 7. Initial App Startup
// ==========================================
function startApp() {
    selectMode('focus');
    loadTasks();
}

startApp();
