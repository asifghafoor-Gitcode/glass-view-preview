/**
 * Glass View Forms — progressive enhancement (ARCH §6). Vanilla JS, no jQuery, deferred.
 *
 * Without this file the form posts normally (admin-post.php) and the server re-shows errors. With it:
 * the form is sent to the REST route with fetch, server messages are shown next to each field (aria-invalid +
 * aria-describedby) and in a summary that receives focus; on success the form is reset and the status message
 * receives focus. The server is the only judge of validity, so messages are the same with and without JS.
 */
(() => {
	const l10n = window.glassviewForms || {};

	const describe = (el, id, add) => {
		const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).filter((x) => x !== id);
		if (add) {
			ids.push(id);
		}
		if (ids.length) {
			el.setAttribute('aria-describedby', ids.join(' '));
		} else {
			el.removeAttribute('aria-describedby');
		}
	};

	// Controls of a field: the input/select/textarea, or every input of a radio/checkbox group.
	const controlsOf = (form, uid, fieldId) => {
		const el = form.querySelector(`#${CSS.escape(`${uid}-${fieldId}`)}`);
		if (!el) {
			return [];
		}
		return el.matches('fieldset') ? [...el.querySelectorAll('input')] : [el];
	};

	const clearErrors = (form, uid, summary) => {
		form.querySelectorAll('.gv-form__field.has-error').forEach((field) => field.classList.remove('has-error'));
		form.querySelectorAll('.gv-form__error').forEach((p) => {
			p.textContent = '';
			p.hidden = true;
		});
		form.querySelectorAll('[aria-invalid]').forEach((el) => {
			el.removeAttribute('aria-invalid');
			const describedBy = (el.getAttribute('aria-describedby') || '').split(/\s+/).find((id) => id.endsWith('-error'));
			if (describedBy) {
				describe(el, describedBy, false);
			}
		});
		summary.hidden = true;
		summary.removeAttribute('role');
		summary.replaceChildren();
	};

	const showErrors = (form, uid, summary, errors) => {
		const entries = Object.entries(errors);
		const title = document.createElement('p');
		title.className = 'gv-form__summary-title';
		title.textContent = entries.length === 1 ? l10n.fixOne : l10n.fixMany;
		const list = document.createElement('ul');

		entries.forEach(([fieldId, message]) => {
			const errorId = `${uid}-${fieldId}-error`;
			const error = document.getElementById(errorId);
			if (error) {
				error.textContent = message;
				error.hidden = false;
				error.closest('.gv-form__field')?.classList.add('has-error');
			}
			controlsOf(form, uid, fieldId).forEach((control) => {
				control.setAttribute('aria-invalid', 'true');
				describe(control, errorId, true);
			});
			const item = document.createElement('li');
			const link = document.createElement('a');
			link.href = `#${uid}-${fieldId}`;
			link.textContent = message;
			link.addEventListener('click', (event) => {
				const first = controlsOf(form, uid, fieldId)[0];
				if (first) {
					event.preventDefault();
					first.focus();
				}
			});
			item.append(link);
			list.append(item);
		});

		summary.replaceChildren(title, list);
		summary.hidden = false;
		summary.setAttribute('role', 'alert');
		summary.focus();
	};

	// Spam layer (TASKS 4.4): fresh tokens on first interaction, so cached pages still get valid ones.
	const refreshTokens = async (form) => {
		const url = form.dataset.gvTokenUrl;
		if (!url) {
			return;
		}
		try {
			const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' });
			if (!response.ok) {
				return;
			}
			const data = await response.json();
			const set = (selector, value) => {
				const el = form.querySelector(selector);
				if (el && value) {
					el.value = value;
				}
			};
			set('[data-gv-token]', data.token);
			set('[data-gv-js]', data.js);
			// New question only if the visitor hasn't started answering the current one.
			const answer = form.querySelector('[name="gvf_captcha"]');
			if (data.captcha && answer && answer.value === '' && document.activeElement !== answer) {
				set('[data-gv-captcha-token]', data.captcha.token);
				const text = form.querySelector('[data-gv-captcha-text]');
				if (text) {
					text.textContent = data.captcha.text;
				}
			}
		} catch {
			// Network error: the server still accepts the tokens printed in the page.
		}
	};

	// With a working captcha service, the built-in question (no-JS fallback) is hidden; shown again on failure.
	const fallbackOf = (form) => form.querySelector('[data-gv-captcha-fallback]');
	const watchProvider = (form) => {
		const box = form.querySelector('[data-gv-captcha]');
		const fallback = fallbackOf(form);
		if (!box || !fallback) {
			return;
		}
		const ready = {
			turnstile: () => window.turnstile,
			hcaptcha: () => window.hcaptcha,
			recaptcha: () => window.grecaptcha && window.grecaptcha.execute,
		}[box.dataset.gvCaptcha];
		let tries = 0;
		const timer = window.setInterval(() => {
			tries += 1;
			if (ready && ready()) {
				fallback.hidden = true;
				window.clearInterval(timer);
			} else if (tries > 40) {
				window.clearInterval(timer); // Service script didn't load (blocked/offline): keep the question.
			}
		}, 250);
	};

	const resetProvider = (form) => {
		const widget = form.querySelector('.cf-turnstile, .h-captcha');
		try {
			if (widget && widget.classList.contains('cf-turnstile') && window.turnstile) {
				window.turnstile.reset(widget);
			}
			if (widget && widget.classList.contains('h-captcha') && window.hcaptcha) {
				window.hcaptcha.reset();
			}
		} catch {
			// Nothing to reset.
		}
	};

	const recaptchaToken = async (form) => {
		const field = form.querySelector('[data-gv-recaptcha]');
		if (!field || !window.grecaptcha || !window.grecaptcha.execute) {
			return;
		}
		try {
			await new Promise((resolve) => window.grecaptcha.ready(resolve));
			field.value = await window.grecaptcha.execute(field.dataset.gvRecaptcha, { action: field.dataset.gvRecaptchaAction });
		} catch {
			field.value = ''; // The server then asks for the built-in question.
		}
	};

	const init = (form) => {
		const endpoint = form.dataset.gvRest;
		if (!endpoint || !window.fetch || !window.FormData) {
			return; // Normal POST fallback.
		}
		const uid = form.id;
		const summary = form.querySelector('.gv-form__summary');
		const status = form.querySelector('.gv-form__status');
		const button = form.querySelector('.gv-form__submit');
		const label = button ? button.textContent : '';
		let busy = false;

		form.noValidate = true; // The server's messages replace the browser bubbles (same wording with and without JS).

		let refreshed = false;
		const firstTouch = () => {
			if (!refreshed) {
				refreshed = true;
				refreshTokens(form);
			}
		};
		form.addEventListener('focusin', firstTouch);
		form.addEventListener('input', firstTouch);
		watchProvider(form);

		form.addEventListener('submit', async (event) => {
			event.preventDefault();
			if (busy) {
				return;
			}
			busy = true;
			form.setAttribute('aria-busy', 'true');
			if (button) {
				button.setAttribute('aria-disabled', 'true');
				button.textContent = l10n.sending || label;
			}
			clearErrors(form, uid, summary);
			status.replaceChildren();
			if (!refreshed) {
				refreshed = true;
				await refreshTokens(form);
			}
			await recaptchaToken(form);

			try {
				const response = await fetch(endpoint, {
					method: 'POST',
					body: new FormData(form),
					credentials: 'same-origin',
					headers: { Accept: 'application/json' },
				});
				const data = await response.json().catch(() => ({}));

				if (response.ok && data.ok) {
					form.reset(); // Also puts hidden tokens back to the page's values …
					refreshTokens(form); // … so fetch fresh ones (and a question that matches its token).
					const p = document.createElement('p');
					p.textContent = data.message;
					status.replaceChildren(p);
					status.focus();
				} else if (data.errors && Object.keys(data.errors).length) {
					// Show the built-in question only when the service gave no token (script blocked/failed). A token the
					// service rejected can't be rescued by the question, so then the widget is just reset for a retry.
					const serviceToken = form.querySelector('[name="cf-turnstile-response"], [name="h-captcha-response"], [name="g-recaptcha-response"]');
					if (data.errors.captcha && fallbackOf(form) && !(serviceToken && serviceToken.value)) {
						fallbackOf(form).hidden = false;
					}
					showErrors(form, uid, summary, data.errors);
				} else {
					const p = document.createElement('p');
					p.textContent = data.message || l10n.failed;
					status.replaceChildren(p);
					status.focus();
				}
			} catch {
				const p = document.createElement('p');
				p.textContent = l10n.failed;
				status.replaceChildren(p);
				status.focus();
			} finally {
				resetProvider(form); // Service tokens are single-use.
				busy = false;
				form.removeAttribute('aria-busy');
				if (button) {
					button.removeAttribute('aria-disabled');
					button.textContent = label;
				}
			}
		});
	};

	document.querySelectorAll('form[data-gv-form]').forEach(init);
})();
