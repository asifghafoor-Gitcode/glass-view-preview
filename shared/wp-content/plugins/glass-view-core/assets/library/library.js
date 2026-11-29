/**
 * Glass View library in the Elementor editor (TASKS D.3).
 *
 * 1. Adds a "Glass View" button to Elementor's "add section" template (next to "+" and the folder button).
 * 2. The button opens a native <dialog> (Esc closes it, focus stays inside): categories, search, preview cards.
 * 3. Choosing a card fetches the item (REST glassview/v1/library/{id}) and inserts it at that add-section's
 *    position with Elementor's `document/elements/import` command (one undo step).
 *
 * Config: window.glassviewLibrary (Library\Editor::enqueue).
 */
( function () {
	'use strict';

	const cfg = window.glassviewLibrary;
	if ( ! cfg || ! Array.isArray( cfg.items ) || ! cfg.items.length ) {
		return;
	}
	const t = cfg.i18n;
	const BUTTON_CLASS = 'glassview-library-add'; // no "gv-" in the class: the theme resets gv- buttons (elementor-compat.css).

	/* ---------- 1. Button in the add-section template ---------- */

	function patchTemplate() {
		const tpl = document.getElementById( 'tmpl-elementor-add-section' );
		if ( ! tpl || tpl.textContent.includes( BUTTON_CLASS ) ) {
			return;
		}
		const button =
			'<button type="button" class="elementor-add-section-area-button ' + BUTTON_CLASS + '" data-tooltip="' + escapeHtml( t.button ) + '" aria-label="' + escapeHtml( t.button ) + '">' +
			'<span class="glassview-library-add__mark" aria-hidden="true">GV</span></button>';
		const marker = '<div class="elementor-add-section-drag-title">';
		if ( tpl.textContent.includes( marker ) ) {
			tpl.textContent = tpl.textContent.replace( marker, button + marker );
			if ( window.Marionette && Marionette.TemplateCache ) {
				Marionette.TemplateCache.clear( '#tmpl-elementor-add-section' );
			}
		}
	}

	function bindPreview() {
		if ( ! window.elementor || ! elementor.$previewContents ) {
			return;
		}
		elementor.$previewContents.off( 'click.gvlib' ).on( 'click.gvlib', '.' + BUTTON_CLASS, function ( event ) {
			event.preventDefault();
			event.stopPropagation();
			open( this.closest( '.elementor-add-section' ) );
		} );
	}

	/* ---------- 2. Dialog ---------- */

	let dialog, list, search, status, nav, countEl;
	let category = '';
	let target = null; // the add-section element the button was in.
	let busy = false;

	function build() {
		dialog = document.createElement( 'dialog' );
		dialog.className = 'gv-library';
		dialog.setAttribute( 'aria-labelledby', 'gv-library-title' );
		dialog.innerHTML =
			'<div class="gv-library__head">' +
				'<h2 id="gv-library-title" class="gv-library__title"><span class="gv-library__mark" aria-hidden="true">GV</span>' + escapeHtml( t.title ) + '</h2>' +
				'<label class="gv-library__search"><span class="screen-reader-text">' + escapeHtml( t.search ) + '</span>' +
					'<input type="search" placeholder="' + escapeHtml( t.search ) + '" autocomplete="off"></label>' +
				'<button type="button" class="gv-library__close" aria-label="' + escapeHtml( t.close ) + '"><i class="eicon-close" aria-hidden="true"></i></button>' +
			'</div>' +
			'<div class="gv-library__body">' +
				'<nav class="gv-library__nav" aria-label="' + escapeHtml( t.title ) + '"><ul></ul></nav>' +
				'<div class="gv-library__main">' +
					'<p class="gv-library__hint">' + escapeHtml( t.hint ) + ' <span class="gv-library__count"></span></p>' +
					'<ul class="gv-library__grid"></ul>' +
					'<p class="gv-library__status" role="status" aria-live="polite"></p>' +
				'</div>' +
			'</div>';
		document.body.appendChild( dialog );

		list = dialog.querySelector( '.gv-library__grid' );
		search = dialog.querySelector( 'input[type="search"]' );
		status = dialog.querySelector( '.gv-library__status' );
		nav = dialog.querySelector( '.gv-library__nav ul' );
		countEl = dialog.querySelector( '.gv-library__count' );

		const cats = [ { id: '', label: t.all, count: cfg.items.length } ].concat( cfg.categories );
		nav.innerHTML = cats.map( ( c ) =>
			'<li><button type="button" data-category="' + escapeHtml( c.id ) + '" aria-pressed="' + ( c.id === category ) + '">' +
			escapeHtml( c.label ) + ' <span class="gv-library__n">' + c.count + '</span></button></li>'
		).join( '' );

		nav.addEventListener( 'click', ( e ) => {
			const btn = e.target.closest( 'button[data-category]' );
			if ( ! btn ) {
				return;
			}
			category = btn.dataset.category;
			nav.querySelectorAll( 'button' ).forEach( ( b ) => b.setAttribute( 'aria-pressed', String( b === btn ) ) );
			render();
		} );
		search.addEventListener( 'input', render );
		dialog.querySelector( '.gv-library__close' ).addEventListener( 'click', () => dialog.close() );
		dialog.addEventListener( 'click', ( e ) => {
			if ( e.target === dialog ) {
				dialog.close(); // click on the backdrop.
			}
		} );
		list.addEventListener( 'click', ( e ) => {
			const card = e.target.closest( 'button[data-id]' );
			if ( card ) {
				insert( card.dataset.id, card );
			}
		} );
		// Elementor's editor shortcuts swallow Escape before the dialog's own "cancel": close it here, and keep
		// keys typed in the dialog away from Elementor's shortcuts (e.g. Delete would remove the selected element).
		dialog.addEventListener( 'keydown', ( e ) => {
			if ( 'Escape' === e.key ) {
				e.preventDefault();
				dialog.close();
			}
			e.stopPropagation();
		} );
		dialog.addEventListener( 'close', () => {
			// Back to where the user was: the add-section button (in the preview frame) if it still exists.
			const back = target && target.isConnected ? target.querySelector( '.' + BUTTON_CLASS ) : null;
			if ( back ) {
				back.focus();
			}
		} );
	}

	function render() {
		const q = search.value.trim().toLowerCase();
		const items = cfg.items.filter( ( i ) =>
			( ! category || i.category === category ) &&
			( ! q || i.title.toLowerCase().includes( q ) || i.category.includes( q ) )
		);
		countEl.textContent = t.count.replace( '%d', items.length );
		if ( ! items.length ) {
			list.innerHTML = '<li class="gv-library__empty">' + escapeHtml( t.none ) + '</li>';
			return;
		}
		const label = {};
		cfg.categories.forEach( ( c ) => ( label[ c.id ] = c.label ) );
		list.innerHTML = items.map( ( i ) =>
			'<li><button type="button" class="gv-library__item" data-id="' + escapeHtml( i.id ) + '">' +
				'<span class="gv-library__thumb">' +
					( i.thumb ? '<img src="' + escapeHtml( i.thumb ) + '" alt="" loading="lazy" decoding="async">' : '' ) +
				'</span>' +
				'<span class="gv-library__name">' + escapeHtml( i.title ) + '</span>' +
				'<span class="gv-library__cat">' + escapeHtml( label[ i.category ] || i.category ) + '</span>' +
			'</button></li>'
		).join( '' );
	}

	function open( addSection ) {
		if ( ! dialog ) {
			build();
		}
		target = addSection || null;
		status.textContent = '';
		render();
		dialog.showModal();
		search.focus();
	}

	/* ---------- 3. Insert ---------- */

	function position() {
		// An inline add-section (opened from a section's "+") sits right before the element it adds above.
		if ( ! target || ! target.classList.contains( 'elementor-add-section-inline' ) ) {
			return undefined;
		}
		const next = target.nextElementSibling;
		const preview = elementor.getPreviewContainer();
		const index = preview.children.findIndex( ( c ) => c.view && c.view.el === next );
		return index >= 0 ? index : undefined;
	}

	async function insert( id, card ) {
		if ( busy ) {
			return;
		}
		busy = true;
		card.setAttribute( 'aria-busy', 'true' );
		status.textContent = t.inserting;
		try {
			const res = await fetch( cfg.rest + encodeURIComponent( id ), {
				credentials: 'same-origin',
				headers: { 'X-WP-Nonce': cfg.nonce, Accept: 'application/json' },
			} );
			const data = await res.json();
			if ( ! res.ok || ! Array.isArray( data.content ) ) {
				throw new Error( ( data && data.message ) || res.statusText );
			}
			const at = position();
			const options = {};
			if ( undefined !== at ) {
				options.at = at;
			}
			await $e.run( 'document/elements/import', {
				model: new Backbone.Model( { title: data.title } ),
				data: { content: data.content },
				options,
			} );
			status.textContent = t.inserted;
			if ( target && target.classList.contains( 'elementor-add-section-inline' ) ) {
				const close = target.querySelector( '.elementor-add-section-close' );
				if ( close ) {
					close.click();
				}
			}
			dialog.close();
		} catch ( err ) {
			status.textContent = t.error + ( err && err.message ? ' (' + err.message + ')' : '' );
			window.console && console.error( 'Glass View library:', err ); // eslint-disable-line no-console
		} finally {
			busy = false;
			card.removeAttribute( 'aria-busy' );
		}
	}

	/* ---------- Helpers + start ---------- */

	function escapeHtml( s ) {
		return String( s ).replace( /[&<>"']/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ c ] ) );
	}

	patchTemplate();
	if ( window.jQuery ) {
		jQuery( window ).on( 'elementor:init', () => {
			patchTemplate();
			elementor.on( 'preview:loaded', () => {
				patchTemplate();
				bindPreview();
			} );
		} );
	}
	// The script can load after elementor:init (it is enqueued after Elementor's own scripts).
	if ( window.elementor && elementor.on ) {
		elementor.on( 'preview:loaded', () => {
			patchTemplate();
			bindPreview();
		} );
		bindPreview();
	}
}() );
