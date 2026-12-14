// editor.js - Full TalphaPy fix (non-blocking preload)

let pyodidePromise = null;
let pyodidePrefetched = false;

const PYODIDE_VERSION = "0.24.1";
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

function loadPyodideScript() {
    return new Promise((resolve, reject) => {
        if (window.loadPyodide) return resolve();
        const script = document.createElement('script');
        script.src = PYODIDE_BASE + "pyodide.js";
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load Pyodide'));
        document.head.appendChild(script);
    });
}

// Downloads the Pyodide files into cache WITHOUT compiling WASM (zero UI freeze)
function prefetchPyodideFiles() {
    if (pyodidePrefetched) return;
    pyodidePrefetched = true;

    const files = [
        "pyodide.js",
        "pyodide.asm.js",
        "pyodide.asm.wasm",
        "python_stdlib.zip",
        "pyodide-lock.json"
    ];

    files.forEach((file) => {
        fetch(PYODIDE_BASE + file, { cache: "force-cache" }).catch(() => {});
    });
}

// Actually compiles and starts Python. Called when user opens editor / runs code.
function preloadPyodide() {
    if (window.pyodide) return Promise.resolve(window.pyodide);
    if (pyodidePromise) return pyodidePromise;

    pyodidePromise = (async () => {
        await loadPyodideScript();
        window.pyodide = await loadPyodide({
            indexURL: PYODIDE_BASE
        });
        return window.pyodide;
    })();

    pyodidePromise.catch(() => { pyodidePromise = null; });
    return pyodidePromise;
}
window.preloadPyodide = preloadPyodide;

function hashString(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
}

let activeSaveKey = 'talphapy_code_default';

function insertSymbol(symbol, targetId) {
    const ta = document.getElementById(targetId);
    if (!ta) return;
    const startPos = ta.selectionStart;
    const endPos = ta.selectionEnd;
    let cursorOffset = symbol.length;
    if (symbol === 'print()' || symbol === 'input()' || symbol === 'range()') cursorOffset = symbol.length - 1;
    if (symbol === 'for i in range():') cursorOffset = 15;
    ta.value = ta.value.substring(0, startPos) + symbol + ta.value.substring(endPos, ta.value.length);
    ta.selectionStart = ta.selectionEnd = startPos + cursorOffset;
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function openEditorModal(initialCode = '') {
    document.getElementById('editor-modal').style.display = 'flex';
    const ta = document.getElementById('modal-code');
    const snippetId = initialCode ? hashString(initialCode) : 'default';
    activeSaveKey = 'talphapy_code_' + snippetId;
    const savedCode = localStorage.getItem(activeSaveKey);
    if (savedCode !== null) ta.value = savedCode;
    else if (initialCode) {
        const div = document.createElement('div');
        div.innerHTML = initialCode;
        ta.value = div.textContent;
    } else ta.value = '';
    ta.focus();

    // Start compiling Python only now that the user actually wants the editor
    preloadPyodide().catch(() => {});
}

document.addEventListener('input', function(e) {
    if (e.target && e.target.id === 'modal-code') {
        localStorage.setItem(activeSaveKey, e.target.value);
    }
});

function copyCode() {
    const code = document.getElementById('modal-code').value;
    navigator.clipboard.writeText(code).then(() => alert("Code copied!"));
}

function clearCode() {
    document.getElementById('modal-code').value = "";
    document.getElementById('modal-output').innerText = "";
    localStorage.removeItem(activeSaveKey);
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}

async function runModalCode() {
    const code = document.getElementById('modal-code').value;
    const output = document.getElementById('modal-output');
    const runBtn = document.getElementById('modal-run-btn');
    if (!code.trim()) return;

    runBtn.disabled = true;
    output.innerHTML = '<span style="color:#94a3b8;">⏳ Running…</span>';

    try {
        const py = await preloadPyodide();
        const outBuf = [], errBuf = [];
        py.setStdout({ batched: (t) => outBuf.push(t) });
        py.setStderr({ batched: (t) => errBuf.push(t) });
        await py.runPythonAsync(code);

        const out = outBuf.join(''), err = errBuf.join('');
        let html = '<div style="margin-bottom:8px; font-weight:bold; color:#10b981;">✅ Success</div>';
        if (out) html += '<div style="color:#fff; white-space:pre-wrap;">' + escapeHtml(out) + '</div>';
        else html += '<div style="color:#94a3b8; font-style:italic;">[Program finished with no output]</div>';
        if (err) html += '<div style="color:#fbbf24; margin-top:8px; font-size:12px;">⚠️ Warnings:<br><span style="white-space:pre-wrap;">' + escapeHtml(err) + '</span></div>';
        output.innerHTML = html;
    } catch (error) {
        const msg = error.message || String(error);
        let errorType = '', cleanMsg = msg;
        const m = msg.match(/^(\w+(?:Error|Exception)):?\s*(.*?)(?:\n|$)/);
        if (m) { errorType = m[1]; cleanMsg = m[2] || m[1]; }
        output.innerHTML =
            '<div style="margin-bottom:8px; font-weight:bold; color:#ef4444;">❌ ' + escapeHtml(errorType || 'Error') + '</div>' +
            '<div style="color:#fca5a5; white-space:pre-wrap;">' + escapeHtml(cleanMsg) + '</div>' +
            '<details style="margin-top:12px; color:#666; font-size:11px;"><summary style="cursor:pointer;">Full details</summary><pre style="white-space:pre-wrap; margin-top:8px;">' + escapeHtml(msg) + '</pre></details>';
    }
    runBtn.disabled = false;
}

function setupGlobalEditor() {
    const fab = document.createElement('button');
    fab.className = 'fab-editor';
    fab.innerHTML = '💻';
    fab.onclick = () => openEditorModal();
    document.body.appendChild(fab);

    const modal = document.createElement('div');
    modal.id = 'editor-modal';
    modal.className = 'editor-modal-overlay';
    modal.innerHTML = `
        <div class="editor-modal-content">
            <div class="editor-modal-header">
                <span>🐍 Python Playground</span>
                <button class="close-modal" onclick="document.getElementById('editor-modal').style.display='none'">✖</button>
            </div>
            <textarea id="modal-code" class="code-area" placeholder="Type Python code here..." spellcheck="false" style="height: 120px; flex-shrink: 0;"></textarea>
            <div class="symbol-bar">
                <button onclick="insertSymbol('(', 'modal-code')">(</button>
                <button onclick="insertSymbol(')', 'modal-code')">)</button>
                <button onclick="insertSymbol('[', 'modal-code')">[</button>
                <button onclick="insertSymbol(']', 'modal-code')">]</button>
                <button onclick="insertSymbol('&quot;', 'modal-code')">"</button>
                <button onclick="insertSymbol('&#39;', 'modal-code')">'</button>
                <button onclick="insertSymbol(':', 'modal-code')">:</button>
                <button onclick="insertSymbol(',', 'modal-code')">,</button>
                <button onclick="insertSymbol('=', 'modal-code')">=</button>
                <button onclick="insertSymbol('==', 'modal-code')">==</button>
                <button onclick="insertSymbol('+', 'modal-code')">+</button>
                <button onclick="insertSymbol('-', 'modal-code')">-</button>
                <button onclick="insertSymbol('*', 'modal-code')">*</button>
                <button onclick="insertSymbol('/', 'modal-code')">/</button>
                <button onclick="insertSymbol('%', 'modal-code')">%</button>
                <button onclick="insertSymbol('**', 'modal-code')">**</button>
                <button onclick="insertSymbol('#', 'modal-code')">#</button>
                <button onclick="insertSymbol('print()', 'modal-code')" style="color: var(--gold); font-weight: bold;">print()</button>
                <button onclick="insertSymbol('input()', 'modal-code')" style="color: var(--gold); font-weight: bold;">input()</button>
                <button onclick="insertSymbol('for i in range():', 'modal-code')" style="color: #c678dd; font-weight: bold;">for loop</button>
            </div>
            <div style="display: flex; gap: 8px; padding: 8px; background: #2d2d2d;">
                <button id="modal-run-btn" class="run-btn" onclick="runModalCode()" style="flex: 2;">▶ Run Code</button>
                <button class="run-btn" onclick="copyCode()" style="flex: 1; background: #4b5563;">📋 Copy</button>
                <button class="run-btn" onclick="clearCode()" style="flex: 1; background: #ef4444;">🗑️ Clear</button>
            </div>
            <div class="output-header">Output:</div>
            <pre id="modal-output" class="code-output" style="max-height: 100px; overflow-y: auto; margin:0; font-family:monospace;"></pre>
        </div>
    `;
    document.body.appendChild(modal);
}

function shuffleQuestionsInPlace() {
    try {
        window.eval(`
            if (typeof questions !== 'undefined' && Array.isArray(questions)) {
                for (let i = questions.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [questions[i], questions[j]] = [questions[j], questions[i]];
                }
                questions.forEach(q => {
                    if (q && Array.isArray(q.options)) {
                        for (let i = q.options.length - 1; i > 0; i--) {
                            const j = Math.floor(Math.random() * (i + 1));
                            [q.options[i], q.options[j]] = [q.options[j], q.options[i]];
                        }
                    }
                });
            }
        `);
    } catch (e) { /* ignore */ }
}

function resetQuizState() {
    try {
        window.eval(`
            if (typeof currentQuestion !== 'undefined') currentQuestion = 0;
            if (typeof score !== 'undefined') score = 0;
            if (typeof wrongAnswers !== 'undefined') wrongAnswers = [];
        `);
    } catch (e) { /* ignore */ }
}

document.addEventListener('click', function(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (!btn.innerText || !btn.innerText.includes('Retry Quiz')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    shuffleQuestionsInPlace();
    resetQuizState();
    try { window.eval(`if (typeof currentStep !== 'undefined') currentStep = 7;`); } catch(err) {}
    const optContainer = document.getElementById('options-container');
    const fb = document.getElementById('feedback');
    const sub = document.getElementById('subtitle');
    if (optContainer) optContainer.innerHTML = '';
    if (fb) { fb.style.display = 'none'; fb.innerHTML = ''; }
    if (sub) sub.innerText = 'Assessment (4/5 to pass)';
    if (typeof window.loadQuestion === 'function') window.loadQuestion();
}, true);

document.addEventListener('click', function(e) {
    const btn = e.target.closest('button');
    if (!btn || btn.id !== 'nextBtn') return;
    if (btn.innerText !== 'Start Quiz →') return;
    shuffleQuestionsInPlace();
    resetQuizState();
}, true);

function setupQuizCrashFix() {
    const check = () => {
        const feedback = document.getElementById('feedback');
        if (!feedback) { setTimeout(check, 500); return; }
        const observer = new MutationObserver(() => {
            const btn = feedback.querySelector('button');
            if (!btn) return;
            if ((btn.innerText || '') !== 'Next Question →') return;
            const qText = (document.getElementById('question-text') || {}).textContent || '';
            const m = qText.match(/Q(\d+)\/(\d+)/);
            if (!m) return;
            if (parseInt(m[1]) === parseInt(m[2])) {
                btn.innerText = 'See Results 🎉';
                btn.onclick = () => { if (typeof window.showResults === 'function') window.showResults(); };
            }
        });
        observer.observe(feedback, { childList: true, subtree: true });
    };
    check();
}

document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement('style');
    style.innerHTML = `
        .fab-editor { position: fixed; bottom: 85px; right: 20px; width: 56px; height: 56px; border-radius: 50%; background: var(--gold); color: var(--bg-color); font-size: 24px; border: none; box-shadow: 0 4px 10px rgba(0,0,0,0.3); z-index: 1500; cursor: pointer; display: flex; align-items: center; justify-content: center; }
        .fab-editor:active { transform: scale(0.95); }
        .editor-modal-overlay { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9); display: none; justify-content: center; align-items: center; z-index: 2000; padding: 10px; }
        .editor-modal-content { background: #1e1e1e; width: 100%; max-width: 480px; border-radius: 12px; border: 1px solid #333; display: flex; flex-direction: column; max-height: 90dvh; overflow-y: auto; }
        .editor-modal-header { background: #2d2d2d; color: #ccc; padding: 12px; font-weight: bold; display: flex; justify-content: space-between; align-items: center; position: sticky; top: 0; z-index: 10; }
        .close-modal { background: none; border: none; color: #fff; font-size: 18px; cursor: pointer; }
        .code-area { width: 100%; background: #1e1e1e; color: #d4d4d4; border: none; padding: 12px; font-family: 'Courier New', Courier, monospace; font-size: 14px; resize: none; outline: none; }
        .symbol-bar { display: flex; flex-wrap: wrap; background: #2d2d2d; padding: 8px; gap: 6px; }
        .symbol-bar button { background: #3c3c3c; color: #fff; border: none; padding: 6px 10px; border-radius: 6px; font-size: 14px; font-family: monospace; cursor: pointer; }
        .symbol-bar button:active { background: #555; }
        .run-btn { padding: 12px; color: white; font-weight: bold; border: none; font-size: 14px; cursor: pointer; border-radius: 6px; }
        .run-btn:disabled { background: #2e7d32; opacity: 0.7; }
        .output-header { background: #2d2d2d; color: #ccc; font-size: 12px; padding: 4px 12px; }
        .code-output { background: #000; color: #fff; min-height: 40px; padding: 12px; font-size: 14px; white-space: pre-wrap; line-height: 1.4; }
        @media (min-width: 768px) { .symbol-bar { display: none; } .editor-modal-content { max-width: 800px; } }
        .btn-practice { display: block; width: 100%; background: var(--gold); color: var(--bg-color); border: none; padding: 12px 16px; border-radius: 10px; font-size: 15px; font-weight: 700; cursor: pointer; margin: 8px 0 16px 0; text-align: center; transition: transform 0.1s; }
        .btn-practice:active { transform: scale(0.97); }
    `;
    document.head.appendChild(style);
    setupGlobalEditor();
    setupQuizCrashFix();

    // ONLY prefetch files in background — do NOT compile WASM on page load
    prefetchPyodideFiles();
});
