/* Tools → Import demo (TASKS S.3, D.7b): imports, removes or switches starter sites step by step through admin-ajax,
   with a progress bar. Switch = remove the imported starter, then import the chosen one. */
(() => {
	const cfg = window.glassviewDemo;
	const buttons = document.querySelectorAll('[data-glassview-demo]');
	const box = document.querySelector('.glassview-demo__progress');
	if (!cfg || !box) {
		return;
	}
	const bar = box.querySelector('progress');
	const status = box.querySelector('.glassview-demo__status');
	const notices = box.querySelector('.glassview-demo__notices');
	const seen = new Set();

	const step = async (op, starter) => {
		const body = new URLSearchParams({ action: 'glassview_demo_step', _ajax_nonce: cfg.nonce, op, starter: starter || '' });
		const res = await fetch(cfg.ajax, { method: 'POST', credentials: 'same-origin', body });
		const json = await res.json().catch(() => null);
		if (!res.ok || !json || !json.success) {
			throw new Error((json && json.data && json.data.message) || cfg.error);
		}
		return json.data;
	};

	const loop = async (op, starter) => {
		for (let i = 0; i < 500; i++) {
			const data = await step(op, starter);
			bar.value = data.percent;
			status.textContent = data.message;
			(data.notices || []).forEach((n) => {
				if (!seen.has(n)) {
					seen.add(n);
					const li = document.createElement('li');
					li.textContent = n;
					notices.appendChild(li);
				}
			});
			if (data.done) {
				return;
			}
		}
		throw new Error(cfg.error);
	};

	const run = async (op, starter) => {
		if ((op === 'remove' && !window.confirm(cfg.confirm)) || (op === 'switch' && !window.confirm(cfg.switch))) {
			return;
		}
		buttons.forEach((b) => { b.disabled = true; });
		box.hidden = false;
		box.scrollIntoView({ block: 'nearest' });
		try {
			if (op === 'switch') {
				status.textContent = cfg.removing;
				await loop('remove', '');
				bar.value = 0;
			}
			await loop(op === 'remove' ? 'remove' : 'import', starter);
			window.setTimeout(() => window.location.reload(), 1200);
		} catch (err) {
			status.textContent = err.message || cfg.error;
			buttons.forEach((b) => { b.disabled = false; });
		}
	};

	buttons.forEach((b) => b.addEventListener('click', () => run(b.dataset.glassviewDemo, b.dataset.starter || '')));
	document.querySelectorAll('.glassview-demo__delete').forEach((a) => a.addEventListener('click', (e) => {
		if (!window.confirm(a.dataset.confirm || a.textContent + '?')) {
			e.preventDefault();
		}
	}));
})();
