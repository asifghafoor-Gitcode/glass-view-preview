/**
 * Glass View Forms — field builder (form edit screen). Vanilla JS, no jQuery.
 * Adds/moves/removes field rows, shows only the settings that fit the field type, keeps focus on the control
 * the user acted on, and announces changes in a live region. Without JS the rows still work as plain inputs.
 */
(() => {
	const l10n = window.glassviewFormsEditor || {};
	const list = document.querySelector('[data-gvf-rows]');
	const template = document.querySelector('[data-gvf-template]');
	const live = document.querySelector('[data-gvf-live]');
	if (!list || !template) {
		return;
	}

	const announce = (text) => {
		if (live) {
			live.textContent = '';
			window.setTimeout(() => { live.textContent = text; }, 50);
		}
	};

	const applyType = (row) => {
		const type = row.querySelector('[data-gvf-type]').value;
		row.dataset.type = type;
		row.querySelectorAll('[data-gvf-show]').forEach((el) => {
			el.hidden = !el.dataset.gvfShow.split(' ').includes(type);
		});
	};

	const setTitle = (row) => {
		const label = row.querySelector('[data-gvf-label]').value.trim();
		row.querySelector('[data-gvf-title]').textContent = label || row.querySelector('[data-gvf-title]').dataset.empty || '…';
	};

	const init = (row) => {
		const title = row.querySelector('[data-gvf-title]');
		title.dataset.empty = title.dataset.empty || title.textContent;
		row.querySelector('[data-gvf-actions]').hidden = false;
		applyType(row);
	};

	// With JS, the spare empty row isn't needed ("Add field" does that).
	list.querySelectorAll('.gvf-row--new').forEach((row) => row.remove());
	list.querySelectorAll('[data-gvf-row]').forEach(init);

	let counter = 0;
	document.querySelector('[data-gvf-add]')?.addEventListener('click', () => {
		counter += 1;
		const html = template.innerHTML.replaceAll('__INDEX__', `n${Date.now()}${counter}`);
		list.insertAdjacentHTML('beforeend', html);
		const row = list.lastElementChild;
		init(row);
		row.querySelector('[data-gvf-label]').focus();
		announce(l10n.added || '');
	});

	list.addEventListener('change', (event) => {
		if (event.target.matches('[data-gvf-type]')) {
			applyType(event.target.closest('[data-gvf-row]'));
		}
	});

	list.addEventListener('input', (event) => {
		if (event.target.matches('[data-gvf-label]')) {
			setTitle(event.target.closest('[data-gvf-row]'));
		}
	});

	list.addEventListener('click', (event) => {
		const button = event.target.closest('[data-gvf-up], [data-gvf-down], [data-gvf-remove]');
		if (!button) {
			return;
		}
		const row = button.closest('[data-gvf-row]');

		if (button.hasAttribute('data-gvf-remove')) {
			if (!window.confirm(l10n.confirm || 'Remove?')) {
				return;
			}
			const next = row.nextElementSibling || row.previousElementSibling;
			row.remove();
			(next?.querySelector('[data-gvf-label]') || document.querySelector('[data-gvf-add]'))?.focus();
			announce(l10n.removed || '');
			return;
		}

		if (button.hasAttribute('data-gvf-up') && row.previousElementSibling) {
			row.previousElementSibling.before(row);
		} else if (button.hasAttribute('data-gvf-down') && row.nextElementSibling) {
			row.nextElementSibling.after(row);
		} else {
			return;
		}
		button.focus();
		announce(l10n.moved || '');
	});
})();
