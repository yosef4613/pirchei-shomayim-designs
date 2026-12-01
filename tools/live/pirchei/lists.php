<?php
/**
 * רשימות מאזור הניהול:
 * - ילדים שנרשמו לחוג בטלפון (הוספה ועריכה ידנית), וייבוא רשימות חוגים קיימות מאקסל
 * - כתובות שכבר מקבלות עדכונים מהמקהלה — הוספה ידנית או מרשימה
 * - מי שהסיר את עצמו מהרשימה לא נכנס אליה שוב בייבוא (שומרים רק טביעה של הכתובת)
 * הקובץ עצמו נקרא בדפדפן; לשרת מגיעות שורות מוכנות. לא נשלחים מיילים להורים או לנמענים.
 */
if (!defined('ABSPATH')) {
	exit;
}

const PS_UNSUB_OPTION = 'ps_unsub_hashes';

add_action('rest_api_init', function () {
	$can = function () { return ps_is_manager(); };
	register_rest_route('ps/v1', '/admin/inquiry', ['methods' => 'POST', 'callback' => 'ps_admin_inquiry_add', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/inquiries/import', ['methods' => 'POST', 'callback' => 'ps_admin_inquiries_import', 'permission_callback' => $can]);
	register_rest_route('ps/v1', '/admin/subscribers/add', ['methods' => 'POST', 'callback' => 'ps_admin_subscribers_add', 'permission_callback' => $can]);
});

/* ------------------------------------------------------------------
 * ילדים בחוגים
 * ------------------------------------------------------------------ */

/** טלפון ישראלי בצורה אחידה: 0501234567 ← 050-1234567. אם זה לא נראה כמו טלפון — משאירים כמו שהוא */
function ps_phone_fix($v) {
	$parts = preg_split('~\s*[/,;|]\s*~u', trim((string) $v));
	$out = [];
	foreach ($parts as $p) {
		$d = preg_replace('/\D/', '', $p);
		if (strpos($d, '972') === 0 && strlen($d) >= 11) {
			$d = '0' . substr($d, 3);
		}
		if ((strlen($d) === 9 && $d[0] !== '0') || (strlen($d) === 8 && strpos('23489', $d[0]) !== false)) {
			$d = '0' . $d; // אקסל מוחק את האפס שבהתחלה (נייד: 9 ספרות, קווי: 8)
		}
		if (strlen($d) === 10 && strpos($d, '05') === 0) {
			$out[] = substr($d, 0, 3) . '-' . substr($d, 3);
		} elseif (strlen($d) === 9 && $d[0] === '0') {
			$out[] = substr($d, 0, 2) . '-' . substr($d, 2);
		} elseif ($p !== '') {
			$out[] = $p;
		}
	}
	return mb_substr(implode(' / ', array_unique($out)), 0, 40);
}

/**
 * ניקוי פרטי ילד שהמנהל הזין. $strict — טופס ידני (מחזירים שגיאות לתיקון);
 * בייבוא — שדה לא תקין עובר להערות, ורק בלי שם או בלי חוג השורה נדחית.
 */
function ps_inq_clean($p, $strict) {
	$d = [
		'branch' => isset($p['branch']) ? (string) $p['branch'] : '',
		'child'  => ps_text(isset($p['child']) ? $p['child'] : ''),
		'parent' => ps_text(isset($p['parent']) ? $p['parent'] : ''),
		'phone'  => ps_phone_fix(ps_text(isset($p['phone']) ? $p['phone'] : '', 60)),
		// בלי רווחים וסימני כיוון בלתי נראים (נשארים לפעמים אחרי החלפת שפת מקלדת)
		'email'  => strtolower((string) preg_replace('/[\s\x{00A0}\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FEFF}]+/u', '', (string) (isset($p['email']) ? $p['email'] : ''))),
		'age'    => isset($p['age']) && $p['age'] !== '' ? (int) $p['age'] : 0,
		'cheder' => ps_text(isset($p['cheder']) ? $p['cheder'] : ''),
		'grade'  => ps_text(isset($p['grade']) ? $p['grade'] : '', 20),
		'notes'  => mb_substr(sanitize_textarea_field(isset($p['notes']) ? (string) $p['notes'] : ''), 0, 1000),
	];
	$err = [];
	$extra = [];
	if (!isset(PS_BRANCHES[$d['branch']])) {
		$err['branch'] = 'required';
	}
	if ($d['child'] === '' && $d['parent'] === '') {
		$err['child'] = 'required';
	}
	if ($d['email'] !== '' && !is_email($d['email'])) {
		if ($strict) { $err['email'] = 'invalid'; } else { $extra[] = 'מייל: ' . ps_text($d['email']); }
		$d['email'] = $strict ? $d['email'] : '';
	}
	$d['email'] = $d['email'] !== '' ? sanitize_email($d['email']) : '';
	if ($d['phone'] !== '' && $strict && !preg_match('/\d{9,}/', preg_replace('/\D/', '', $d['phone']))) {
		$err['phone'] = 'invalid';
	}
	if ($d['age'] !== 0 && ($d['age'] < 3 || $d['age'] > 18)) {
		if ($strict) { $err['age'] = 'invalid'; } else { $extra[] = 'גיל: ' . $d['age']; }
		$d['age'] = $strict ? $d['age'] : 0;
	}
	if ($extra) {
		$d['notes'] = trim($d['notes'] . ($d['notes'] !== '' ? "\n" : '') . implode(' · ', $extra));
	}
	return [$d, $err];
}

function ps_inq_title($d) {
	$kid = $d['child'] !== '' ? $d['child'] : 'בן';
	$who = $d['parent'] !== '' ? $d['parent'] . ' · ' : '';
	return $who . $kid . ($d['age'] ? ' (' . $d['age'] . ')' : '') . ' · ' . PS_BRANCHES[$d['branch']]['he'];
}

/** מפתח לזיהוי כפילות: אותו חוג, אותו טלפון ואותו ילד (בלי טלפון — אותו ילד ואותו הורה) */
function ps_inq_key($d) {
	$n = function ($s) { return preg_replace('/[\s\'"׳״`.\-]+/u', '', mb_strtolower((string) $s)); };
	$phone = preg_replace('/\D/', '', (string) $d['phone']);
	if (strpos($phone, '972') === 0 && strlen($phone) >= 11) {
		$phone = '0' . substr($phone, 3);
	}
	if ((strlen($phone) === 9 && $phone[0] !== '0') || (strlen($phone) === 8 && strpos('23489', $phone[0]) !== false)) {
		$phone = '0' . $phone;
	}
	$phone = substr($phone, 0, 10);
	return $d['branch'] . '|' . $phone . '|' . $n($d['child']) . '|' . ($phone === '' ? $n($d['parent']) : '');
}

function ps_inq_store($d, $status, $note, $source, $id = 0) {
	$post = ['post_type' => 'ps_inquiry', 'post_status' => 'private', 'post_title' => ps_inq_title($d)];
	if ($id) {
		$post['ID'] = $id;
		$id = wp_update_post($post, true);
	} else {
		$id = wp_insert_post($post, true);
	}
	if (is_wp_error($id) || !$id) {
		return 0;
	}
	foreach ($d as $k => $v) {
		update_post_meta($id, '_ps_' . $k, $v);
	}
	if ($status !== null) {
		update_post_meta($id, '_ps_status', in_array($status, PS_STATUSES, true) ? $status : 'accepted');
	}
	if ($note !== null) {
		update_post_meta($id, '_ps_note', mb_substr(sanitize_textarea_field((string) $note), 0, 1000));
	}
	if ($source !== null) {
		update_post_meta($id, '_ps_source', $source);
		update_post_meta($id, '_ps_lang', 'he');
		update_post_meta($id, '_ps_added_by', get_current_user_id());
	}
	return $id;
}

/** המפתחות של כל מה שכבר שמור — כדי לא להכניס פעמיים */
function ps_inq_existing_keys($skip_id = 0) {
	$keys = [];
	$ids = get_posts(['post_type' => 'ps_inquiry', 'post_status' => 'private', 'numberposts' => 5000, 'fields' => 'ids']);
	update_meta_cache('post', $ids); // שאילתה אחת לכל הפרטים, במקום ארבע לכל פנייה
	foreach ($ids as $pid) {
		if ((int) $pid === (int) $skip_id) {
			continue;
		}
		$m = function ($k) use ($pid) { return (string) get_post_meta($pid, '_ps_' . $k, true); };
		$keys[ps_inq_key(['branch' => $m('branch'), 'phone' => $m('phone'), 'child' => $m('child'), 'parent' => $m('parent')])] = (int) $pid;
	}
	return $keys;
}

/** הוספת ילד אחד (למשל מי שנרשם בטלפון) */
function ps_admin_inquiry_add(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	list($d, $err) = ps_inq_clean($p, true);
	if ($err) {
		return ps_private(ps_fail('invalid', 400, $err));
	}
	$keys = ps_inq_existing_keys();
	$k = ps_inq_key($d);
	if (isset($keys[$k]) && empty($p['force'])) {
		return ps_private(ps_fail('exists', 409, ['id' => $keys[$k]]));
	}
	$id = ps_inq_store($d, isset($p['status']) ? (string) $p['status'] : 'accepted', isset($p['note']) ? $p['note'] : '', 'manual');
	if (!$id) {
		return ps_private(ps_fail('store', 500));
	}
	ps_reach_sync_inquiry($id);
	return ps_admin_ok(['item' => ps_admin_inquiry_row(get_post($id))]);
}

/** עריכת הפרטים של פנייה קיימת (נקרא מ־admin/inquiry/{id} עם fields) */
function ps_admin_inquiry_edit($id, $fields) {
	list($d, $err) = ps_inq_clean((array) $fields, true);
	if ($err) {
		return ps_private(ps_fail('invalid', 400, $err));
	}
	// שדות שהטופס של המנהל לא נוגע בהם (נושאי עדכונים, שפה) נשארים כמו שהם
	$before = ['email' => (string) get_post_meta($id, '_ps_email', true), 'branch' => (string) get_post_meta($id, '_ps_branch', true)];
	if (!ps_inq_store($d, null, null, null, $id)) {
		return ps_private(ps_fail('store', 500));
	}
	if ($before['email'] !== $d['email'] || $before['branch'] !== $d['branch']) {
		ps_reach_sync_inquiry($id, $before); // עבר חוג או החליף מייל — מעדכנים את הרשימות
	}
	return ps_admin_ok(['item' => ps_admin_inquiry_row(get_post($id))]);
}

/** ייבוא רשימת ילדים (עד 200 שורות בכל פעם; הדפדפן שולח במנות) */
function ps_admin_inquiries_import(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	$items = isset($p['items']) && is_array($p['items']) ? array_slice($p['items'], 0, 200) : [];
	$status = isset($p['status']) && in_array($p['status'], PS_STATUSES, true) ? $p['status'] : 'accepted';
	$note = isset($p['note']) ? ps_text($p['note'], 200) : '';
	$dry = !empty($p['dry_run']);
	if (!$items) {
		return ps_private(ps_fail('empty', 400));
	}
	$keys = ps_inq_existing_keys();
	$added = 0;
	$dup = 0;
	$bad = [];
	$new_ids = [];
	foreach ($items as $i => $row) {
		list($d, $err) = ps_inq_clean(is_array($row) ? $row : [], false);
		if ($err) {
			$bad[] = ['row' => isset($row['row']) ? (int) $row['row'] : $i + 1, 'reason' => isset($err['branch']) ? 'branch' : 'name'];
			continue;
		}
		$k = ps_inq_key($d);
		if (isset($keys[$k])) {
			$dup++;
			continue;
		}
		$new_id = $dry ? 0 : ps_inq_store($d, $status, $note, 'import');
		if (!$dry && !$new_id) {
			$bad[] = ['row' => isset($row['row']) ? (int) $row['row'] : $i + 1, 'reason' => 'store'];
			continue;
		}
		if ($new_id) {
			$new_ids[] = $new_id;
		}
		$keys[$k] = -1;
		$added++;
	}
	$reach = $new_ids && $status === 'accepted' ? ps_reach_bulk($new_ids) : null; // מי שהתקבל — לרשימות התפוצה של החוגים
	return ps_admin_ok(['added' => $added, 'dup' => $dup, 'bad' => $bad, 'dry_run' => $dry, 'reach' => $reach]);
}

/* ------------------------------------------------------------------
 * רשימת התפוצה: הוספת כתובות שכבר מקבלות עדכונים מהמקהלה
 * ------------------------------------------------------------------ */

function ps_unsub_hash($email) {
	return hash('sha256', ps_canon_email($email));
}

/** מי שהסיר את עצמו (או שהמנהל הסיר) — נרשם כאן, כדי שייבוא לא יחזיר אותו לרשימה */
function ps_suppress($email, $on = true) {
	if (trim((string) $email) === '') {
		return;
	}
	$list = get_option(PS_UNSUB_OPTION, []);
	$list = is_array($list) ? $list : [];
	$h = ps_unsub_hash($email);
	if ($on) {
		$list[$h] = time();
	} elseif (isset($list[$h])) {
		unset($list[$h]);
	} else {
		return;
	}
	update_option(PS_UNSUB_OPTION, $list, false);
}

function ps_is_suppressed($email) {
	$list = get_option(PS_UNSUB_OPTION, []);
	return is_array($list) && isset($list[ps_unsub_hash($email)]);
}

function ps_admin_subscribers_add(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	$items = isset($p['items']) && is_array($p['items']) ? array_slice($p['items'], 0, 500) : [];
	$topics = ps_topics(isset($p['topics']) ? $p['topics'] : []);
	$force = !empty($p['force']);
	$source = isset($p['source']) && $p['source'] === 'import' ? 'import' : 'manual';
	if (empty($p['consent'])) {
		return ps_private(ps_fail('invalid', 400, ['consent' => 'required']));
	}
	if (!$topics) {
		return ps_private(ps_fail('invalid', 400, ['topics' => 'required']));
	}
	if (!$items) {
		return ps_private(ps_fail('empty', 400));
	}
	// כל הכתובות הקיימות, בצורה אחת (ג׳ימייל: בלי נקודות ובלי +תוספת)
	$have = [];
	$ids = get_posts(['post_type' => 'ps_subscriber', 'post_status' => 'private', 'numberposts' => 10000, 'fields' => 'ids']);
	update_meta_cache('post', $ids);
	foreach ($ids as $sid) {
		$have[ps_canon_email(get_post_meta($sid, '_ps_email', true))] = (int) $sid;
	}
	$res = ['added' => 0, 'updated' => 0, 'exists' => 0, 'suppressed' => [], 'bad' => []];
	$seen = [];
	foreach ($items as $it) {
		$raw = is_array($it) ? (isset($it['email']) ? $it['email'] : '') : $it;
		$email = sanitize_email(strtolower(trim((string) $raw)));
		$name = is_array($it) && isset($it['name']) ? ps_text($it['name']) : '';
		if ($email === '' || !is_email($email)) {
			if (count($res['bad']) < 30) { $res['bad'][] = ps_text($raw, 80); }
			continue;
		}
		$c = ps_canon_email($email);
		if (isset($seen[$c])) {
			continue;
		}
		$seen[$c] = 1;
		if (!$force && ps_is_suppressed($email)) {
			$res['suppressed'][] = $email;
			continue;
		}
		if (isset($have[$c])) {
			$sid = $have[$c];
			$old = get_post_meta($sid, '_ps_topics', true);
			$old = is_array($old) ? $old : [];
			$merged = array_values(array_unique(array_merge($old, $topics)));
			$was = (bool) get_post_meta($sid, '_ps_verified', true);
			if ($was && count($merged) === count($old)) {
				$res['exists']++;
				continue;
			}
			update_post_meta($sid, '_ps_topics', $merged);
			if (!$was) {
				update_post_meta($sid, '_ps_verified', 1);
				update_post_meta($sid, '_ps_verified_at', current_time('mysql'));
			}
			if ($name !== '' && !get_post_meta($sid, '_ps_name', true)) {
				update_post_meta($sid, '_ps_name', $name);
			}
			$res['updated']++;
			continue;
		}
		$sid = wp_insert_post(['post_type' => 'ps_subscriber', 'post_status' => 'private', 'post_title' => $name !== '' ? $name . ' · ' . $email : $email]);
		if (!$sid || is_wp_error($sid)) {
			continue;
		}
		foreach (['email' => $email, 'name' => $name, 'topics' => $topics, 'source' => $source, 'lang' => 'he', 'verified' => 1,
			'verified_at' => current_time('mysql'), 'token' => wp_generate_password(32, false, false), 'added_by' => get_current_user_id()] as $k => $v) {
			update_post_meta($sid, '_ps_' . $k, $v);
		}
		if ($force) {
			ps_suppress($email, false);
		}
		$have[$c] = (int) $sid;
		$res['added']++;
	}
	return ps_admin_ok($res);
}
