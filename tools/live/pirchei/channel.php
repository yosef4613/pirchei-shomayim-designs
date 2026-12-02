<?php
/**
 * מספרי הערוץ באתר (״צפיות בערוץ״) — מתעדכנים לבד מהערוץ, דרך הממשק הרשמי של גוגל (YouTube Data API).
 * המפתח של גוגל נשמר מאזור הניהול (בשרת בלבד). בלי מפתח — מוצג המספר שנכתב בבנייה.
 * בדפים: {{PSV:he:n:125}} / {{PSV:he:s}} — המספר והסיומת (״אלף״, ״מיליון״) לפי השפה.
 */
if (!defined('ABSPATH')) {
	exit;
}

const PS_YT_HANDLE = '@-pircheishomayimboyschoir7232';
const PS_YT_STALE = 6 * HOUR_IN_SECONDS;

add_action('rest_api_init', function () {
	register_rest_route('ps/v1', '/admin/channel', ['methods' => 'POST', 'callback' => 'ps_admin_channel', 'permission_callback' => function () { return ps_is_manager(); }]);
});

/* רענון אוטומטי פעמיים ביום (ובכל כניסה לאזור הניהול, אם עבר זמן) */
add_action('ps_channel_refresh_event', function () { ps_channel_refresh(false); });
add_action('init', function () {
	if (!wp_next_scheduled('ps_channel_refresh_event')) {
		wp_schedule_event(time() + 300, 'twicedaily', 'ps_channel_refresh_event');
	}
});

function ps_channel_stats() {
	$s = get_option('ps_channel_stats', []);
	return is_array($s) ? $s : [];
}

/** פנייה לגוגל. מחזיר [מספרים, שגיאה] */
function ps_channel_fetch($key) {
	$url = 'https://www.googleapis.com/youtube/v3/channels?part=statistics&forHandle=' . rawurlencode(PS_YT_HANDLE) . '&key=' . rawurlencode($key);
	$r = wp_remote_get($url, ['timeout' => 10]);
	if (is_wp_error($r)) {
		return [null, 'unreachable'];
	}
	$code = (int) wp_remote_retrieve_response_code($r);
	$d = json_decode((string) wp_remote_retrieve_body($r), true);
	if ($code !== 200) {
		return [null, $code === 400 || $code === 403 ? 'rejected' : 'unreachable'];
	}
	$st = isset($d['items'][0]['statistics']) ? $d['items'][0]['statistics'] : null;
	if (!$st || !isset($st['viewCount'])) {
		return [null, 'no_channel'];
	}
	return [[
		'views' => (int) $st['viewCount'],
		'subs' => isset($st['subscriberCount']) && empty($st['hiddenSubscriberCount']) ? (int) $st['subscriberCount'] : 0,
		'videos' => isset($st['videoCount']) ? (int) $st['videoCount'] : 0,
		'updated' => time(),
	], ''];
}

function ps_channel_refresh($force) {
	$key = (string) get_option('ps_yt_key', '');
	if ($key === '') {
		return false;
	}
	$s = ps_channel_stats();
	if (!$force && !empty($s['updated']) && time() - (int) $s['updated'] < PS_YT_STALE) {
		return true;
	}
	list($new, $err) = ps_channel_fetch($key);
	if ($new) {
		update_option('ps_channel_stats', $new, true);
		return true;
	}
	$s['error'] = $err;
	$s['tried'] = time();
	update_option('ps_channel_stats', $s, true);
	return false;
}

/** המספר והסיומת לתצוגה: עד מיליון — באלפים; מעל — במיליונים, עם ספרה אחת אחרי הנקודה */
function ps_channel_format($lang, $fallback) {
	$s = ps_channel_stats();
	$v = isset($s['views']) ? (int) $s['views'] : 0;
	if ($v <= 0) {
		return [(string) $fallback, $lang === 'en' ? 'K+' : ' אלף'];
	}
	if ($v >= 1000000) {
		$n = rtrim(rtrim(number_format(floor($v / 100000) / 10, 1, '.', ''), '0'), '.');
		return [$n, $lang === 'en' ? 'M+' : ' מיליון'];
	}
	return [(string) max(1, (int) floor($v / 1000)), $lang === 'en' ? 'K+' : ' אלף'];
}

/** מחליף את המספרים בדף (נקרא מ־ps_render_page) */
function ps_channel_fill($body) {
	if (strpos($body, '{{PSV:') === false) {
		return $body;
	}
	return preg_replace_callback('/\{\{PSV:(he|en):(n|s|subs)(?::(\d+))?\}\}/', function ($m) {
		if ($m[2] === 'subs') { // מספר המנויים בערוץ — המספר המלא (בלי מספר עדכני — מה שנכתב בבנייה)
			$st = ps_channel_stats();
			return (string) (!empty($st['subs']) ? (int) $st['subs'] : (isset($m[3]) && $m[3] !== '' ? (int) $m[3] : 0));
		}
		list($n, $suf) = ps_channel_format($m[1], isset($m[3]) && $m[3] !== '' ? (int) $m[3] : 125);
		return $m[2] === 'n' ? $n : esc_html($suf);
	}, $body);
}

function ps_channel_state() {
	ps_channel_refresh(false); // אם עבר זמן — מרעננים עכשיו
	$s = ps_channel_stats();
	return [
		'connected' => get_option('ps_yt_key', '') !== '',
		'views' => isset($s['views']) ? (int) $s['views'] : 0,
		'subs' => isset($s['subs']) ? (int) $s['subs'] : 0,
		'videos' => isset($s['videos']) ? (int) $s['videos'] : 0,
		'updated' => !empty($s['updated']) ? gmdate('c', (int) $s['updated']) : '',
		'error' => isset($s['error']) && (empty($s['updated']) || (isset($s['tried']) && $s['tried'] > $s['updated'])) ? (string) $s['error'] : '',
	];
}

/** שמירת המפתח (אחרי בדיקה מול גוגל), עדכון עכשיו, או ניתוק */
function ps_admin_channel(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	if (!empty($p['disconnect'])) {
		delete_option('ps_yt_key');
		return ps_admin_ok(['channel' => ps_channel_state()]);
	}
	if (!empty($p['refresh'])) {
		ps_channel_refresh(true);
		return ps_admin_ok(['channel' => ps_channel_state()]);
	}
	$key = trim((string) (isset($p['key']) ? $p['key'] : ''));
	if (!preg_match('/^[A-Za-z0-9_\-]{20,80}$/', $key)) {
		return ps_private(ps_fail('invalid', 400, ['key' => 'invalid']));
	}
	list($new, $err) = ps_channel_fetch($key);
	if (!$new) {
		return ps_private(ps_fail('rejected', 400, ['key' => $err]));
	}
	update_option('ps_yt_key', $key, false);
	update_option('ps_channel_stats', $new, true);
	return ps_admin_ok(['channel' => ps_channel_state()]);
}
