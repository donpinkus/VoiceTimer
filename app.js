// Voice Timer App
// Wake word: "MLB"

class VoiceTimerApp {
    constructor() {
        this.timers = [];
        this.timerCounter = 0;
        this.recognition = null;
        this.isListening = false;
        this.wakeWordDetected = false;
        this.audioContext = null;
        this.alarmAudio = null;
        this.activeAlarms = [];

        this.initElements();
        this.loadTimers();
        this.initSpeechRecognition();
        this.initAudio();
        this.startTimerUpdates();

        // Bind dismiss button
        document.getElementById('dismissAlarm').addEventListener('click', () => this.dismissAlarm());
    }

    initElements() {
        this.statusIndicator = document.getElementById('statusIndicator');
        this.voiceStatus = document.querySelector('.voice-status');
        this.statusText = document.getElementById('statusText');
        this.transcript = document.getElementById('transcript');
        this.transcriptContainer = document.getElementById('transcriptContainer');
        this.feedbackMessage = document.getElementById('feedbackMessage');
        this.timersGrid = document.getElementById('timersGrid');
        this.noTimers = document.getElementById('noTimers');
        this.alarmOverlay = document.getElementById('alarmOverlay');
        this.alarmTimerName = document.getElementById('alarmTimerName');
    }

    // ==================== Speech Recognition ====================

    initSpeechRecognition() {
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            this.showFeedback('Speech recognition not supported in this browser. Try Chrome.', 'error');
            this.statusText.textContent = 'Speech recognition not supported';
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        this.recognition = new SpeechRecognition();
        this.recognition.continuous = true;
        this.recognition.interimResults = true;
        this.recognition.lang = 'en-US';

        this.recognition.onstart = () => {
            this.isListening = true;
            this.updateVoiceStatus('listening');
        };

        this.recognition.onresult = (event) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalTranscript += transcript;
                } else {
                    interimTranscript += transcript;
                }
            }

            // Show what we're hearing
            const currentTranscript = finalTranscript || interimTranscript;
            if (currentTranscript) {
                this.transcript.textContent = `"${currentTranscript}"`;
            }

            // Check for wake word in final transcript
            if (finalTranscript) {
                this.processTranscript(finalTranscript);
            }
        };

        this.recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            if (event.error === 'not-allowed') {
                this.showFeedback('Microphone access denied. Please allow microphone access.', 'error');
                this.statusText.textContent = 'Microphone access denied';
            } else if (event.error !== 'no-speech') {
                this.updateVoiceStatus('error');
            }
        };

        this.recognition.onend = () => {
            this.isListening = false;
            // Auto-restart unless there was an error
            if (this.recognition) {
                setTimeout(() => {
                    this.startListening();
                }, 100);
            }
        };

        this.startListening();
    }

    startListening() {
        if (this.recognition && !this.isListening) {
            try {
                this.recognition.start();
            } catch (e) {
                // Already started
            }
        }
    }

    updateVoiceStatus(status) {
        this.voiceStatus.className = 'voice-status ' + status;

        switch (status) {
            case 'listening':
                this.statusText.textContent = 'Listening for "MLB"...';
                break;
            case 'wake-detected':
                this.statusText.textContent = 'Wake word detected! Listening for command...';
                break;
            case 'processing':
                this.statusText.textContent = 'Processing command...';
                break;
            case 'error':
                this.statusText.textContent = 'Error occurred. Retrying...';
                break;
        }
    }

    processTranscript(text) {
        const lowerText = text.toLowerCase().trim();

        // Check for wake word "MLB" (case insensitive, may be heard as various things)
        const wakeWordPatterns = [
            /\bmlb\b/i,
            /\bem el bee\b/i,
            /\bem elle bee\b/i,
            /\bm l b\b/i
        ];

        let wakeWordIndex = -1;
        for (const pattern of wakeWordPatterns) {
            const match = lowerText.match(pattern);
            if (match) {
                wakeWordIndex = match.index;
                break;
            }
        }

        if (wakeWordIndex !== -1) {
            this.updateVoiceStatus('wake-detected');

            // Extract command after wake word
            const afterWakeWord = lowerText.substring(wakeWordIndex).replace(wakeWordPatterns[0], '').trim();

            // Give a moment to show wake word detected, then process
            setTimeout(() => {
                this.updateVoiceStatus('processing');
                this.parseCommand(afterWakeWord || lowerText);
            }, 300);
        }
    }

    // ==================== Command Parsing ====================

    parseCommand(text) {
        const lowerText = text.toLowerCase().trim();

        // Remove wake word if present
        let command = lowerText.replace(/\bmlb\b/gi, '').trim();

        // Try to match commands
        if (this.trySetTimer(command)) return;
        if (this.tryChangeTimer(command)) return;
        if (this.tryDeleteTimer(command)) return;

        // Command not understood
        this.showFeedback(`Command not understood: "${text}"`, 'warning');
        setTimeout(() => this.updateVoiceStatus('listening'), 1500);
    }

    trySetTimer(command) {
        // Patterns for setting timers:
        // "set timer for X minutes"
        // "set timer for X minutes Y seconds"
        // "set timer for X minutes task name"
        // "set a timer for..."
        // "timer for X minutes"
        // "set timer for 1:15 PM"

        const setTimerPatterns = [
            /(?:set\s+(?:a\s+)?timer\s+(?:for\s+)?|timer\s+(?:for\s+)?)(.+)/i
        ];

        let match = null;
        for (const pattern of setTimerPatterns) {
            match = command.match(pattern);
            if (match) break;
        }

        if (!match) return false;

        const timeSpec = match[1].trim();
        const parsed = this.parseTimeSpec(timeSpec);

        if (parsed) {
            this.createTimer(parsed.seconds, parsed.task);
            return true;
        }

        return false;
    }

    parseTimeSpec(spec) {
        let totalSeconds = 0;
        let task = null;
        let remaining = spec.toLowerCase();

        // Check for absolute time first (e.g., "1:15 PM", "2:30pm")
        const absoluteTimeMatch = remaining.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
        if (absoluteTimeMatch) {
            let hours = parseInt(absoluteTimeMatch[1]);
            const minutes = parseInt(absoluteTimeMatch[2]);
            const ampm = absoluteTimeMatch[3]?.toLowerCase();

            if (ampm === 'pm' && hours !== 12) hours += 12;
            if (ampm === 'am' && hours === 12) hours = 0;

            const now = new Date();
            const target = new Date(now);
            target.setHours(hours, minutes, 0, 0);

            // If time has passed today, set for tomorrow
            if (target <= now) {
                target.setDate(target.getDate() + 1);
            }

            totalSeconds = Math.floor((target - now) / 1000);

            // Get task after the time
            const afterTime = remaining.substring(remaining.indexOf(absoluteTimeMatch[0]) + absoluteTimeMatch[0].length).trim();
            if (afterTime && !/^\d/.test(afterTime)) {
                task = this.cleanTaskName(afterTime);
            }

            return { seconds: totalSeconds, task };
        }

        // Parse duration format: X hours Y minutes Z seconds
        const hourMatch = remaining.match(/(\d+)\s*(?:hour|hr|h)s?/i);
        const minuteMatch = remaining.match(/(\d+)\s*(?:minute|min|m)(?:ute)?s?/i);
        const secondMatch = remaining.match(/(\d+)\s*(?:second|sec|s)(?:ond)?s?/i);

        if (hourMatch) {
            totalSeconds += parseInt(hourMatch[1]) * 3600;
            remaining = remaining.replace(hourMatch[0], '');
        }
        if (minuteMatch) {
            totalSeconds += parseInt(minuteMatch[1]) * 60;
            remaining = remaining.replace(minuteMatch[0], '');
        }
        if (secondMatch) {
            totalSeconds += parseInt(secondMatch[1]);
            remaining = remaining.replace(secondMatch[0], '');
        }

        // Check for simple number (assume minutes)
        if (totalSeconds === 0) {
            const simpleNumber = remaining.match(/^(\d+)(?:\s|$)/);
            if (simpleNumber) {
                totalSeconds = parseInt(simpleNumber[1]) * 60;
                remaining = remaining.substring(simpleNumber[0].length);
            }
        }

        if (totalSeconds === 0) return null;

        // Everything else is the task
        remaining = remaining.replace(/\band\b/gi, '').trim();
        if (remaining && !/^\d/.test(remaining)) {
            task = this.cleanTaskName(remaining);
        }

        return { seconds: totalSeconds, task };
    }

    cleanTaskName(text) {
        // Remove common filler words and clean up
        return text
            .replace(/^(?:for|to|called|named)\s+/i, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    tryChangeTimer(command) {
        // "change timer 1 to 5 minutes"
        // "update timer 2 to 10 minutes"
        const changePattern = /(?:change|update|modify)\s+timer\s*(\d+)\s+to\s+(.+)/i;
        const match = command.match(changePattern);

        if (!match) return false;

        const timerNumber = parseInt(match[1]);
        const newTimeSpec = match[2];
        const parsed = this.parseTimeSpec(newTimeSpec);

        if (!parsed) {
            this.showFeedback(`Could not parse time: "${newTimeSpec}"`, 'error');
            return true;
        }

        const timer = this.timers.find(t => t.number === timerNumber);
        if (!timer) {
            this.showFeedback(`Timer ${timerNumber} not found`, 'error');
            return true;
        }

        this.changeTimer(timer.id, parsed.seconds);
        return true;
    }

    tryDeleteTimer(command) {
        // "delete timer 1"
        // "clear timer 2"
        // "remove timer 3"
        // "cancel timer 1"
        const deletePattern = /(?:delete|clear|remove|cancel)\s+timer\s*(\d+)/i;
        const match = command.match(deletePattern);

        if (!match) return false;

        const timerNumber = parseInt(match[1]);
        const timer = this.timers.find(t => t.number === timerNumber);

        if (!timer) {
            this.showFeedback(`Timer ${timerNumber} not found`, 'error');
            return true;
        }

        this.deleteTimer(timer.id);
        return true;
    }

    // ==================== Timer Management ====================

    createTimer(seconds, task = null) {
        this.timerCounter++;
        const now = Date.now();

        const timer = {
            id: `timer_${now}_${Math.random().toString(36).substr(2, 9)}`,
            number: this.timerCounter,
            task: task || `Timer ${this.timerCounter}`,
            duration: seconds,
            startTime: now,
            endTime: now + (seconds * 1000),
            createdAt: now
        };

        this.timers.push(timer);
        this.saveTimers();
        this.renderTimers();

        const displayName = timer.task !== `Timer ${timer.number}`
            ? `Timer ${timer.number}: ${timer.task}`
            : `Timer ${timer.number}`;

        this.showFeedback(`Created ${displayName} for ${this.formatDuration(seconds)}`, 'success');
        setTimeout(() => this.updateVoiceStatus('listening'), 1500);
    }

    changeTimer(timerId, newSeconds) {
        const timer = this.timers.find(t => t.id === timerId);
        if (!timer) return;

        const now = Date.now();
        timer.duration = newSeconds;
        timer.startTime = now;
        timer.endTime = now + (newSeconds * 1000);

        this.saveTimers();
        this.renderTimers();

        this.showFeedback(`Changed Timer ${timer.number} to ${this.formatDuration(newSeconds)}`, 'success');
        setTimeout(() => this.updateVoiceStatus('listening'), 1500);
    }

    deleteTimer(timerId) {
        const timer = this.timers.find(t => t.id === timerId);
        if (!timer) return;

        const timerNumber = timer.number;
        this.timers = this.timers.filter(t => t.id !== timerId);
        this.saveTimers();
        this.renderTimers();

        this.showFeedback(`Deleted Timer ${timerNumber}`, 'success');
        setTimeout(() => this.updateVoiceStatus('listening'), 1500);
    }

    // ==================== Timer Display ====================

    renderTimers() {
        if (this.timers.length === 0) {
            this.timersGrid.innerHTML = '';
            this.timersGrid.appendChild(this.createNoTimersElement());
            return;
        }

        this.timersGrid.innerHTML = '';

        // Sort by end time
        const sortedTimers = [...this.timers].sort((a, b) => a.endTime - b.endTime);

        for (const timer of sortedTimers) {
            const card = this.createTimerCard(timer);
            this.timersGrid.appendChild(card);
        }
    }

    createNoTimersElement() {
        const div = document.createElement('div');
        div.className = 'no-timers';
        div.id = 'noTimers';
        div.innerHTML = `
            <p>No active timers</p>
            <p class="hint">Say "MLB set timer for 5 minutes" to create one</p>
        `;
        return div;
    }

    createTimerCard(timer) {
        const card = document.createElement('div');
        card.className = 'timer-card';
        card.id = `card_${timer.id}`;

        const now = Date.now();
        const remaining = Math.max(0, timer.endTime - now);
        const progress = Math.max(0, Math.min(100, ((timer.duration * 1000 - remaining) / (timer.duration * 1000)) * 100));

        // Set urgency class
        if (remaining < 10000) {
            card.classList.add('urgent');
        } else if (remaining < 60000) {
            card.classList.add('warning');
        }

        const endTimeStr = new Date(timer.endTime).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });

        card.innerHTML = `
            <div class="timer-header">
                <div>
                    <div class="timer-label">Timer ${timer.number}</div>
                    <div class="timer-task">${this.escapeHtml(timer.task)}</div>
                </div>
                <button class="timer-delete" data-id="${timer.id}" title="Delete timer">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M18 6L6 18M6 6l12 12"/>
                    </svg>
                </button>
            </div>
            <div class="timer-display">
                <div class="timer-remaining">${this.formatDuration(Math.ceil(remaining / 1000))}</div>
                <div class="timer-end-time">Ends at ${endTimeStr}</div>
            </div>
            <div class="timer-progress">
                <div class="timer-progress-bar" style="width: ${progress}%"></div>
            </div>
        `;

        // Add delete button handler
        card.querySelector('.timer-delete').addEventListener('click', (e) => {
            e.stopPropagation();
            this.deleteTimer(timer.id);
        });

        return card;
    }

    updateTimerDisplays() {
        const now = Date.now();
        const expiredTimers = [];

        for (const timer of this.timers) {
            const card = document.getElementById(`card_${timer.id}`);
            if (!card) continue;

            const remaining = Math.max(0, timer.endTime - now);

            if (remaining === 0) {
                expiredTimers.push(timer);
                continue;
            }

            // Update remaining time
            const remainingEl = card.querySelector('.timer-remaining');
            if (remainingEl) {
                remainingEl.textContent = this.formatDuration(Math.ceil(remaining / 1000));
            }

            // Update progress bar
            const progressBar = card.querySelector('.timer-progress-bar');
            if (progressBar) {
                const progress = Math.max(0, Math.min(100, ((timer.duration * 1000 - remaining) / (timer.duration * 1000)) * 100));
                progressBar.style.width = `${progress}%`;
            }

            // Update urgency class
            card.classList.remove('warning', 'urgent');
            if (remaining < 10000) {
                card.classList.add('urgent');
            } else if (remaining < 60000) {
                card.classList.add('warning');
            }
        }

        // Handle expired timers
        for (const timer of expiredTimers) {
            this.timerCompleted(timer);
        }
    }

    timerCompleted(timer) {
        // Remove from active timers
        this.timers = this.timers.filter(t => t.id !== timer.id);
        this.saveTimers();
        this.renderTimers();

        // Show alarm
        this.triggerAlarm(timer);
    }

    startTimerUpdates() {
        setInterval(() => this.updateTimerDisplays(), 1000);
    }

    // ==================== Alarm ====================

    initAudio() {
        // Create audio context for generating alarm sound
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    triggerAlarm(timer) {
        this.activeAlarms.push(timer);

        const displayName = timer.task !== `Timer ${timer.number}`
            ? `Timer ${timer.number}: ${timer.task}`
            : `Timer ${timer.number}`;

        this.alarmTimerName.textContent = displayName;
        this.alarmOverlay.classList.add('active');

        this.playAlarmSound();
    }

    playAlarmSound() {
        if (!this.audioContext) {
            this.initAudio();
        }

        // Resume audio context if suspended
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }

        // Play a pleasant chime sequence
        const playChime = (frequency, startTime, duration) => {
            const oscillator = this.audioContext.createOscillator();
            const gainNode = this.audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(this.audioContext.destination);

            oscillator.frequency.value = frequency;
            oscillator.type = 'sine';

            // Envelope for pleasant sound
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.3, startTime + 0.05);
            gainNode.gain.exponentialRampToValueAtTime(0.01, startTime + duration);

            oscillator.start(startTime);
            oscillator.stop(startTime + duration);
        };

        const now = this.audioContext.currentTime;

        // Play a pleasant chime pattern
        const chimePattern = () => {
            playChime(523.25, now, 0.3);      // C5
            playChime(659.25, now + 0.15, 0.3); // E5
            playChime(783.99, now + 0.3, 0.4);  // G5
            playChime(1046.50, now + 0.45, 0.5); // C6
        };

        chimePattern();

        // Repeat the chime
        this.alarmInterval = setInterval(() => {
            if (this.activeAlarms.length > 0) {
                const now = this.audioContext.currentTime;
                playChime(523.25, now, 0.3);
                playChime(659.25, now + 0.15, 0.3);
                playChime(783.99, now + 0.3, 0.4);
                playChime(1046.50, now + 0.45, 0.5);
            } else {
                clearInterval(this.alarmInterval);
            }
        }, 2000);
    }

    dismissAlarm() {
        this.activeAlarms = [];
        this.alarmOverlay.classList.remove('active');

        if (this.alarmInterval) {
            clearInterval(this.alarmInterval);
            this.alarmInterval = null;
        }
    }

    // ==================== Storage ====================

    saveTimers() {
        const data = {
            timers: this.timers,
            timerCounter: this.timerCounter
        };
        localStorage.setItem('voiceTimers', JSON.stringify(data));
    }

    loadTimers() {
        try {
            const data = JSON.parse(localStorage.getItem('voiceTimers'));
            if (data) {
                this.timers = data.timers || [];
                this.timerCounter = data.timerCounter || 0;

                // Filter out expired timers
                const now = Date.now();
                this.timers = this.timers.filter(t => t.endTime > now);

                this.saveTimers();
                this.renderTimers();
            }
        } catch (e) {
            console.error('Error loading timers:', e);
            this.timers = [];
            this.timerCounter = 0;
        }
    }

    // ==================== Utilities ====================

    formatDuration(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    showFeedback(message, type = 'success') {
        this.feedbackMessage.textContent = message;
        this.feedbackMessage.className = `feedback-message ${type}`;

        // Auto-hide after 3 seconds
        setTimeout(() => {
            this.feedbackMessage.className = 'feedback-message';
        }, 3000);
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.voiceTimerApp = new VoiceTimerApp();
});
