// Office program 1.2.0 has no visit server: the visits tab stays hidden there; a program that has one loads the full module.
if (window.zenitNative && window.zenitNative.visits) import('./visits_crm.js');
else for (const s of ['[data-ot=visits]', '[data-op=visits]']) document.querySelectorAll(s).forEach((e) => { e.hidden = true; e.style.display = 'none'; });
