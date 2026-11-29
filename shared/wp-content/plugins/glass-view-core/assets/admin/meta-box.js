/**
 * Glass View Core — media pickers in the "Details" meta box (gallery = several images, media = one file).
 * Vanilla JS on top of the WordPress media modal (wp.media). Without JS the hidden ID field keeps its value.
 */
(() => {
	const l10n = window.glassviewCoreMeta || {};

	const render = (box, attachments) => {
		const input = box.querySelector('input[type="hidden"]');
		const list = box.querySelector('.gv-meta__thumbs');
		const clear = box.querySelector('[data-gv-media-clear]');
		input.value = attachments.map((a) => a.id).join(',');
		list.replaceChildren(
			...attachments.map((a) => {
				const li = document.createElement('li');
				li.dataset.id = a.id;
				const src = a.sizes?.thumbnail?.url || a.icon;
				if (src) {
					const img = document.createElement('img');
					img.src = src;
					img.alt = '';
					img.width = 80;
					img.height = 80;
					li.append(img);
				}
				const name = document.createElement('span');
				name.textContent = a.title || a.filename || `#${a.id}`;
				li.append(name);
				return li;
			})
		);
		clear.hidden = attachments.length === 0;
	};

	document.addEventListener('click', (event) => {
		const choose = event.target.closest('[data-gv-media-choose]');
		const clearBtn = event.target.closest('[data-gv-media-clear]');
		const box = (choose || clearBtn)?.closest('[data-gv-media]');
		if (!box || !window.wp?.media) {
			return;
		}
		event.preventDefault();

		if (clearBtn) {
			render(box, []);
			return;
		}

		const multiple = box.hasAttribute('data-gv-multiple');
		const type = box.dataset.gvMedia === 'gallery' ? 'image' : box.dataset.gvMedia || undefined;
		const frame = window.wp.media({
			title: multiple ? l10n.chooseImages : l10n.chooseFile,
			button: { text: l10n.use },
			library: type ? { type } : {},
			multiple: multiple ? 'add' : false,
		});

		frame.on('open', () => {
			const selection = frame.state().get('selection');
			box.querySelector('input[type="hidden"]').value
				.split(',')
				.map(Number)
				.filter(Boolean)
				.forEach((id) => {
					const attachment = window.wp.media.attachment(id);
					attachment.fetch();
					selection.add(attachment);
				});
		});

		frame.on('select', () => {
			render(box, frame.state().get('selection').toJSON());
		});

		frame.open();
	});
})();
