<?php
/**
 * שירים חדשים מאזור הניהול: מדביקים קישור, והשיר מופיע באתר —
 * כ״השיר החדש״ בראש אזור השירים, בספריית השירים ובעמוד השירים, ונפתח בנגן של האתר.
 * השירים נשמרים בוורדפרס, ורשימה מוכנה שלהם נשמרת בהגדרה אחת (ps_extra_songs) כדי שהדפים יוגשו מהר.
 * הכנסת השירים לדפים עצמם — ps_render_page בקובץ הראשי.
 */
if (!defined('ABSPATH')) {
	exit;
}

const PS_SONG_CATS = ['clip', 'medley', 'live', 'makhalolam', 'short'];

add_action('init', function () {
	register_post_type('ps_song', ['public' => false, 'show_ui' => false, 'show_in_rest' => false, 'supports' => ['title'], 'labels' => ['name' => 'שירים חדשים']]);
});

add_action('rest_api_init', function () {
	$can = function () { return ps_is_manager(); };
	register_rest_route('ps/v1', '/admin/song', ['methods' => 'POST', 'callback' => 'ps_admin_song', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/song/(?P<id>\d+)', ['methods' => 'POST', 'callback' => 'ps_admin_song', 'permission_callback' => $can]);
});

function ps_song_row($p) {
	$m = function ($k) use ($p) { return get_post_meta($p->ID, '_ps_' . $k, true); };
	return [
		'post' => $p->ID, 'id' => (string) $m('video'), 'title' => $p->post_title, 'title_en' => (string) $m('title_en'),
		'text' => (string) $m('text'), 'text_en' => (string) $m('text_en'), 'cat' => (string) $m('cat'),
		'vertical' => (bool) $m('vertical'), 'thumb' => (string) $m('thumb'), 'date' => get_post_time('c', true, $p),
	];
}

function ps_admin_songs_list() {
	return array_map('ps_song_row', get_posts(['post_type' => 'ps_song', 'post_status' => 'private', 'numberposts' => 200, 'orderby' => 'date', 'order' => 'DESC']));
}

/** הרשימה המוכנה שהדפים משתמשים בה */
function ps_songs_sync() {
	update_option('ps_extra_songs', array_map(function ($r) { unset($r['post']); return $r; }, ps_admin_songs_list()), true);
}

function ps_admin_song(WP_REST_Request $req) {
	$id = isset($req['id']) ? (int) $req['id'] : 0;
	if ($id && get_post_type($id) !== 'ps_song') {
		return ps_private(ps_fail('not_found', 404));
	}
	$p = (array) $req->get_json_params();
	if ($id && !empty($p['delete'])) {
		wp_delete_post($id, true);
		ps_songs_sync();
		return ps_admin_ok();
	}
	$video = ps_video_id(isset($p['video']) ? $p['video'] : '');
	$title = ps_text(isset($p['title']) ? $p['title'] : '', 140);
	$cat = isset($p['cat']) && in_array($p['cat'], PS_SONG_CATS, true) ? $p['cat'] : 'clip';
	$err = [];
	if ($video === '') { $err['video'] = 'invalid'; }
	if ($title === '') { $err['title'] = 'required'; }
	if ($err) {
		return ps_private(ps_fail('invalid', 400, $err));
	}
	// אותו שיר פעמיים — לא
	$tpl = ps_song_tpl_all();
	$exists = in_array($video, isset($tpl['base']) ? (array) $tpl['base'] : [], true);
	foreach (ps_admin_songs_list() as $r) {
		if ($r['id'] === $video && $r['post'] !== $id) { $exists = true; }
	}
	if ($exists) {
		return ps_private(ps_fail('exists', 409));
	}
	$vertical = !empty($p['vertical']) || strpos((string) (isset($p['video']) ? $p['video'] : ''), '/shorts/') !== false || $cat === 'short';
	$post = ['post_type' => 'ps_song', 'post_status' => 'private', 'post_title' => $title];
	if ($id) {
		$post['ID'] = $id;
		$id = wp_update_post($post, true);
	} else {
		$id = wp_insert_post($post, true);
	}
	if (is_wp_error($id)) {
		return ps_private(ps_fail('store', 500));
	}
	$meta = [
		'video' => $video, 'cat' => $vertical ? 'short' : $cat, 'vertical' => $vertical ? 1 : 0, 'thumb' => ps_video_thumb($video),
		'text' => ps_text(isset($p['text']) ? $p['text'] : '', 200), 'title_en' => ps_text(isset($p['title_en']) ? $p['title_en'] : '', 140),
		'text_en' => ps_text(isset($p['text_en']) ? $p['text_en'] : '', 200),
	];
	foreach ($meta as $k => $v) {
		update_post_meta($id, '_ps_' . $k, $v);
	}
	ps_songs_sync();
	return ps_admin_ok(['song' => ps_song_row(get_post($id))]);
}
