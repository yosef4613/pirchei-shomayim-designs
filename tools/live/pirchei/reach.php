<?php
/**
 * חיבור לתוכנית השיווק של הוסטינגר (Reach): הורה של ילד שסומן ״התקבל לחוג״ נכנס לרשימת התפוצה של החוג.
 * שינוי הסטטוס ממנו — יוצא מהרשימה (אם אין לו ילד אחר שהתקבל לאותו חוג).
 * הגדרות (בשרת בלבד, ps-site-config.php): 'reach' => ['profile' => uuid, 'class_tags' => [branch => tag uuid]].
 * מפתח הגישה נשמר מאזור הניהול (אפשרות בוורדפרס), ולא מוצג שוב לאף אחד.
 */
if (!defined('ABSPATH')) {
	exit;
}

const PS_REACH_API = 'https://developers.hostinger.com/api/reach/v1/profiles/';

add_action('rest_api_init', function () {
	$can = function () { return ps_is_manager(); };
	register_rest_route('ps/v1', '/admin/reach', ['methods' => 'POST', 'callback' => 'ps_admin_reach', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/reach/sync', ['methods' => 'POST', 'callback' => 'ps_admin_reach_sync', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/class-mail/preview', ['methods' => 'POST', 'callback' => 'ps_class_mail_preview', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/class-mail/test', ['methods' => 'POST', 'callback' => 'ps_class_mail_test', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/class-mail/send', ['methods' => 'POST', 'callback' => 'ps_class_mail_send', 'permission_callback' => $can]);
});

function ps_reach_cfg() {
	$c = ps_site_config();
	return isset($c['reach']) && is_array($c['reach']) ? $c['reach'] : [];
}

function ps_reach_token() {
	return (string) get_option('ps_reach_token', '');
}

function ps_reach_ready() {
	$c = ps_reach_cfg();
	return ps_reach_token() !== '' && !empty($c['profile']) && !empty($c['class_tags']);
}

function ps_reach_class_tag($branch) {
	$c = ps_reach_cfg();
	return isset($c['class_tags'][$branch]) ? (string) $c['class_tags'][$branch] : '';
}

/** קריאה לשרת של הוסטינגר. מחזיר [קוד, תשובה] — קוד 0 אם לא הייתה תשובה */
function ps_reach_api($method, $path, $body = null, $token = null) {
	$c = ps_reach_cfg();
	$args = ['method' => $method, 'timeout' => 12, 'headers' => [
		'Authorization' => 'Bearer ' . ($token !== null ? $token : ps_reach_token()),
		'Accept' => 'application/json', 'Content-Type' => 'application/json',
	]];
	if ($body !== null) {
		$args['body'] = wp_json_encode($body);
	}
	$r = wp_remote_request(PS_REACH_API . rawurlencode(isset($c['profile']) ? $c['profile'] : '') . $path, $args);
	if (is_wp_error($r)) {
		return [0, null];
	}
	return [(int) wp_remote_retrieve_response_code($r), json_decode((string) wp_remote_retrieve_body($r), true)];
}

function ps_reach_ok($code) {
	return $code >= 200 && $code < 300;
}

/** שם פרטי ושם משפחה מתוך ״שם ההורה״ */
function ps_reach_names($full) {
	$full = trim((string) $full);
	$parts = preg_split('/\s+/u', $full, 2);
	return [$parts[0] ?? '', $parts[1] ?? ''];
}

/** הכנסה לרשימת החוג (גם למי שכבר קיים במערכת — מוסיף לו את החוג) */
function ps_reach_add($email, $parent, $branch) {
	$tag = ps_reach_class_tag($branch);
	if ($tag === '' || !is_email($email)) {
		return false;
	}
	list($first, $last) = ps_reach_names($parent);
	$body = ['email' => $email, 'tag_uuids' => [$tag], 'note' => 'הורה בחוג — מהאתר'];
	if ($first !== '') { $body['name'] = mb_substr($first, 0, 60); }
	if ($last !== '') { $body['surname'] = mb_substr($last, 0, 60); }
	list($code) = ps_reach_api('POST', '/contacts', $body);
	return ps_reach_ok($code);
}

/** הוצאה מרשימת החוג בלבד (איש הקשר נשאר בשאר הרשימות) */
function ps_reach_remove($email, $branch) {
	$tag = ps_reach_class_tag($branch);
	if ($tag === '' || $email === '') {
		return false;
	}
	list($code, $d) = ps_reach_api('GET', '/contacts?search=' . rawurlencode($email) . '&per_page=10');
	if (!ps_reach_ok($code)) {
		return false;
	}
	$uuid = '';
	foreach ((isset($d['data']) && is_array($d['data'])) ? $d['data'] : [] as $ct) {
		if (isset($ct['email'], $ct['uuid']) && strtolower($ct['email']) === strtolower($email)) {
			$uuid = $ct['uuid'];
		}
	}
	if ($uuid === '') {
		return true; // לא נמצא — אין מה להוציא
	}
	list($code) = ps_reach_api('DELETE', '/tags/' . rawurlencode($tag) . '/contacts/' . rawurlencode($uuid));
	return ps_reach_ok($code);
}

/** יש עוד ילד של אותו הורה שהתקבל לאותו חוג? (אז לא מוציאים אותו מהרשימה) */
function ps_reach_other_accepted($id, $email, $branch) {
	foreach (get_posts(['post_type' => 'ps_inquiry', 'post_status' => 'private', 'numberposts' => 50, 'fields' => 'ids',
		'meta_query' => [['key' => '_ps_email', 'value' => $email], ['key' => '_ps_branch', 'value' => $branch], ['key' => '_ps_status', 'value' => 'accepted']]]) as $other) {
		if ((int) $other !== (int) $id) {
			return true;
		}
	}
	return false;
}

/**
 * מעדכן את רשימת החוג לפי מצב הפנייה. $before — המייל והחוג לפני עריכה (אם השתנו).
 * נשמר בפנייה: _ps_reach = in (ברשימה) / err (לא הצליח) / ריק.
 */
function ps_reach_sync_inquiry($id, $before = null) {
	if (!ps_reach_ready() || get_post_type($id) !== 'ps_inquiry' || ps_is_test_title(get_post_field('post_title', $id))) {
		return;
	}
	$m = function ($k) use ($id) { return (string) get_post_meta($id, '_ps_' . $k, true); };
	$email = $m('email');
	$branch = $m('branch');
	$was = $m('reach');
	// המייל או החוג השתנו — יוצא מהרשימה הקודמת
	if ($before && $was === 'in' && ($before['email'] !== $email || $before['branch'] !== $branch) && $before['email'] !== '') {
		if (!ps_reach_other_accepted($id, $before['email'], $before['branch'])) {
			ps_reach_remove($before['email'], $before['branch']);
		}
		$was = '';
		update_post_meta($id, '_ps_reach', '');
	}
	if ($m('status') === 'accepted' && $email !== '') {
		if ($was !== 'in' || $before) {
			update_post_meta($id, '_ps_reach', ps_reach_add($email, $m('parent'), $branch) ? 'in' : 'err');
		}
	} elseif ($was === 'in' || $was === 'err') {
		if ($was === 'in' && !ps_reach_other_accepted($id, $email, $branch)) {
			ps_reach_remove($email, $branch);
		}
		update_post_meta($id, '_ps_reach', '');
	}
}

/** לפני מחיקה לפח — יוצא מרשימת החוג */
add_action('wp_trash_post', function ($id) {
	if (get_post_type($id) === 'ps_inquiry' && get_post_meta($id, '_ps_reach', true) === 'in' && ps_reach_ready()) {
		$email = (string) get_post_meta($id, '_ps_email', true);
		$branch = (string) get_post_meta($id, '_ps_branch', true);
		if (!ps_reach_other_accepted($id, $email, $branch)) {
			ps_reach_remove($email, $branch);
		}
		update_post_meta($id, '_ps_reach', '');
	}
});

/** הכנסה של רבים בבת אחת (ייבוא, או ״הכנסת כל מי שכבר התקבל״) — קריאה אחת לכל חוג */
function ps_reach_bulk($ids) {
	$res = ['added' => 0, 'failed' => 0, 'no_email' => 0];
	if (!ps_reach_ready() || !$ids) {
		return $res;
	}
	update_meta_cache('post', $ids);
	$by = [];
	foreach ($ids as $id) {
		if (ps_is_test_title(get_post_field('post_title', $id)) || get_post_meta($id, '_ps_status', true) !== 'accepted') {
			continue;
		}
		$email = (string) get_post_meta($id, '_ps_email', true);
		if (!is_email($email)) {
			$res['no_email']++;
			continue;
		}
		$by[(string) get_post_meta($id, '_ps_branch', true)][] = $id;
	}
	foreach ($by as $branch => $list) {
		$tag = ps_reach_class_tag($branch);
		$contacts = [];
		foreach ($list as $id) {
			list($first, $last) = ps_reach_names(get_post_meta($id, '_ps_parent', true));
			$ct = ['email' => (string) get_post_meta($id, '_ps_email', true)];
			if ($first !== '') { $ct['name'] = mb_substr($first, 0, 60); }
			if ($last !== '') { $ct['surname'] = mb_substr($last, 0, 60); }
			$contacts[] = $ct;
		}
		$ok = false;
		if ($tag !== '') {
			foreach (array_chunk($contacts, 500) as $chunk) {
				list($code) = ps_reach_api('POST', '/contacts/bulk', ['contacts' => $chunk, 'tag_uuids' => [$tag], 'note' => 'הורה בחוג — מהאתר']);
				$ok = ps_reach_ok($code);
				if (!$ok) {
					break;
				}
			}
		}
		foreach ($list as $id) {
			update_post_meta($id, '_ps_reach', $ok ? 'in' : 'err');
		}
		$res[$ok ? 'added' : 'failed'] += count($list);
	}
	return $res;
}

function ps_reach_state() {
	return ['connected' => ps_reach_token() !== '', 'ready' => ps_reach_ready()];
}

/** שמירת המפתח (אחרי בדיקה מול הוסטינגר), או ניתוק */
function ps_admin_reach(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	if (!empty($p['disconnect'])) {
		delete_option('ps_reach_token');
		return ps_admin_ok(['reach' => ps_reach_state()]);
	}
	$token = trim(preg_replace('/\s+/', '', isset($p['token']) ? (string) $p['token'] : ''));
	if ($token === '' || strlen($token) > 400 || !preg_match('/^[A-Za-z0-9._|=:+\/-]+$/', $token)) {
		return ps_private(ps_fail('invalid', 400, ['token' => 'invalid']));
	}
	if (empty(ps_reach_cfg()['profile'])) {
		return ps_private(ps_fail('not_configured', 400));
	}
	list($code) = ps_reach_api('GET', '/tags', null, $token);
	if (!ps_reach_ok($code)) {
		return ps_private(ps_fail('rejected', 400, ['token' => $code === 401 || $code === 403 ? 'rejected' : 'unreachable']));
	}
	update_option('ps_reach_token', $token, false);
	return ps_admin_ok(['reach' => ps_reach_state()]);
}

/** הכנסת כל מי שכבר סומן ״התקבל לחוג״ (למשל אחרי חיבור, או אם משהו נכשל בדרך) */
function ps_admin_reach_sync() {
	if (!ps_reach_ready()) {
		return ps_private(ps_fail('not_connected', 400));
	}
	$ids = get_posts(['post_type' => 'ps_inquiry', 'post_status' => 'private', 'numberposts' => 5000, 'fields' => 'ids', 'meta_key' => '_ps_status', 'meta_value' => 'accepted']);
	return ps_admin_ok(ps_reach_bulk($ids));
}

/* ------------------------------------------------------------------
 * מייל להורי חוג: נבנה בעיצוב של האתר ונשלח דרך תוכנית השיווק לרשימת החוג
 * (תבנית ← קמפיין ← רשימת החוג ← שליחה). בלי מגבלת 100 ביום של תיבת המייל.
 * ------------------------------------------------------------------ */
function ps_class_segment($branch) {
	$c = ps_reach_cfg();
	return isset($c['class_segments'][$branch]) ? (string) $c['class_segments'][$branch] : '';
}

/** הרשימות שאליהן נשלח: חוג אחד, או ״all״ — כל רשימות החוגים יחד (מי שרשום בשתיים מקבל פעם אחת) */
function ps_class_segments($branch) {
	$ids = $branch === 'all' ? array_keys(PS_BRANCHES) : [$branch];
	return array_values(array_filter(array_map('ps_class_segment', $ids)));
}

function ps_class_name($branch) {
	return $branch === 'all' ? 'כל החוגים' : 'חוג ' . PS_BRANCHES[$branch]['he'];
}

function ps_class_mail_input(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	$branch = isset($p['branch']) && ($p['branch'] === 'all' || isset(PS_BRANCHES[$p['branch']])) ? (string) $p['branch'] : '';
	return [$branch, ps_mailing_fields($p)];
}

/** נושא ותוכן — כמו ״עדכון כללי״, עם שם החוג בראש המייל */
function ps_class_mail_build($branch, $f) {
	list($subject, $o) = ps_mailing_build('general', $f);
	$o['kicker'] = $branch === 'all' ? 'הודעה להורי ילדי החוגים' : 'הודעה להורי חוג ' . PS_BRANCHES[$branch]['he'];
	unset($o['unsub']); // ההסרה מהרשימה — בתחתית שתוכנית השיווק מוסיפה לכל מייל
	$o['note'] = 'קיבלתם את המייל כי ילדכם ' . ($branch === 'all' ? 'באחד מחוגי' : 'בחוג ' . PS_BRANCHES[$branch]['he'] . ' של') . ' מקהלת פרחי שמיים. שאלה? השיבו למייל הזה.';
	return [$subject, $o];
}

/** כמה הורים ברשימת החוג (לפי תוכנית השיווק; בלי חיבור — לפי האתר) */
function ps_class_mail_count($branch) {
	$seg = $branch === 'all' ? '' : ps_class_segment($branch); // לכל החוגים — סופרים כתובות שונות באתר (הורה עם שני ילדים נספר פעם אחת)
	if (ps_reach_ready() && $seg !== '') {
		list($code, $d) = ps_reach_api('GET', '/segmentation/segments/' . rawurlencode($seg) . '/count');
		if (ps_reach_ok($code) && isset($d['count'])) {
			return (int) $d['count'];
		}
	}
	$emails = [];
	$mq = [['key' => '_ps_status', 'value' => 'accepted']];
	if ($branch !== 'all') {
		$mq[] = ['key' => '_ps_branch', 'value' => $branch];
	}
	foreach (get_posts(['post_type' => 'ps_inquiry', 'post_status' => 'private', 'numberposts' => 3000, 'fields' => 'ids', 'meta_query' => $mq]) as $id) {
		$e = strtolower((string) get_post_meta($id, '_ps_email', true));
		if ($e !== '' && !ps_is_test_title(get_post_field('post_title', $id)) && !(function_exists('ps_is_suppressed') && ps_is_suppressed($e))) {
			$emails[$e] = 1;
		}
	}
	return count($emails);
}

function ps_class_mail_preview(WP_REST_Request $req) {
	list($branch, $f) = ps_class_mail_input($req);
	if ($branch === '') {
		return ps_private(ps_fail('invalid', 400, ['branch' => 'required']));
	}
	list($subject, $o) = ps_class_mail_build($branch, $f);
	return ps_admin_ok(['subject' => $subject, 'html' => ps_mail_html('he', $o), 'count' => ps_class_mail_count($branch),
		'ready' => ps_reach_ready() && ps_class_segments($branch), 'errors' => (object) ps_mailing_errors('general', $f)]);
}

function ps_class_mail_test(WP_REST_Request $req) {
	list($branch, $f) = ps_class_mail_input($req);
	if ($branch === '' || ($err = ps_mailing_errors('general', $f))) {
		return ps_private(ps_fail('invalid', 400, $branch === '' ? ['branch' => 'required'] : $err));
	}
	list($subject, $o) = ps_class_mail_build($branch, $f);
	$u = wp_get_current_user();
	$ok = ps_send_mail($u->user_email, '[בדיקה] ' . $subject, 'he', $o, PS_PUBLIC_EMAIL);
	return $ok ? ps_admin_ok(['to' => $u->user_email]) : ps_private(ps_fail('mail', 500));
}

function ps_class_mail_send(WP_REST_Request $req) {
	list($branch, $f) = ps_class_mail_input($req);
	if ($branch === '' || ($err = ps_mailing_errors('general', $f))) {
		return ps_private(ps_fail('invalid', 400, $branch === '' ? ['branch' => 'required'] : $err));
	}
	$segs = ps_class_segments($branch);
	if (!ps_reach_ready() || !$segs) {
		return ps_private(ps_fail('not_connected', 400));
	}
	$count = ps_class_mail_count($branch);
	if ($count < 1) {
		return ps_private(ps_fail('no_recipients', 400));
	}
	list($subject, $o) = ps_class_mail_build($branch, $f);
	$label = ($branch === 'all' ? 'כל החוגים' : PS_BRANCHES[$branch]['he']) . ' · ' . $subject . ' · ' . wp_date('j.n.Y');
	list($code, $t) = ps_reach_api('POST', '/templates', ['title' => mb_substr($label, 0, 250), 'template_content' => ps_mail_html('he', $o)]);
	if (!ps_reach_ok($code) || empty($t['uuid'])) {
		return ps_private(ps_fail('reach_template', 502));
	}
	$pre = '';
	foreach ($o['paras'] as $para) {
		if (mb_strlen($para) > 12) { $pre = $para; break; }
	}
	list($code, $c) = ps_reach_api('POST', '/campaigns', ['sender_name' => 'מקהלת פרחי שמיים', 'sender_email' => PS_PUBLIC_EMAIL,
		'title' => mb_substr('הורי חוג ' . $label, 0, 250), 'subject' => mb_substr($subject, 0, 250), 'template_uuid' => $t['uuid'],
		'metadata' => ['preheader' => mb_substr($pre, 0, 250), 'source' => 'אזור הניהול באתר']]);
	if (!ps_reach_ok($code) || empty($c['uuid'])) {
		return ps_private(ps_fail('reach_campaign', 502));
	}
	list($code) = ps_reach_api('PATCH', '/campaigns/' . rawurlencode($c['uuid']), ['all_contacts' => false, 'segment_uuids' => $segs]);
	if (!ps_reach_ok($code)) {
		return ps_private(ps_fail('reach_audience', 502));
	}
	list($code, $sd) = ps_reach_api('POST', '/campaigns/' . rawurlencode($c['uuid']) . '/send');
	if (!ps_reach_ok($code)) {
		$why = is_array($sd) && isset($sd['message']) ? mb_substr((string) $sd['message'], 0, 200) : '';
		return ps_private(ps_fail('reach_send', 502, ['why' => $why]));
	}
	// בהיסטוריית הדיוורים
	$id = wp_insert_post(['post_type' => 'ps_mailing', 'post_status' => 'private', 'post_title' => $subject], true);
	if (!is_wp_error($id)) {
		foreach (['tpl' => 'class', 'branch' => $branch, 'fields' => $f, 'recipients' => [], 'total' => $count, 'pos' => $count, 'ok' => $count, 'fail' => 0,
			'status' => 'done', 'via' => 'reach', 'campaign' => $c['uuid'], 'by' => wp_get_current_user()->display_name] as $k => $v) {
			update_post_meta($id, '_ps_' . $k, $v);
		}
	}
	return ps_admin_ok(['count' => $count, 'mailing' => !is_wp_error($id) ? ps_mailing_row(get_post($id)) : null]);
}
