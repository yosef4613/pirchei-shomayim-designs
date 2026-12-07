<?php
/**
 * בקשות להזמנת המקהלה: הופעה, או מקהלולם (מקהלה מלמדת קהל).
 * טופס קצר באתר במקום קישור למייל (שלא עושה כלום במחשב בלי תוכנת דואר).
 * הבקשה נשמרת, נשלחת במייל לכל מקבלי ההתראות, ומופיעה באזור הניהול.
 */
if (!defined('ABSPATH')) {
	exit;
}

const PS_BOOK_KINDS = [
	'show' => ['he' => 'הופעה של המקהלה', 'en' => 'Choir performance'],
	'makhalolam' => ['he' => 'מקהלולם — מקהלה מלמדת קהל', 'en' => 'Makhalolam — the choir teaches the audience'],
];

add_action('init', function () {
	register_post_type('ps_booking', [
		'public' => false, 'show_ui' => true, 'show_in_menu' => true, 'show_in_rest' => false,
		'supports' => ['title'], 'capability_type' => 'post', 'map_meta_cap' => true,
		'capabilities' => ['create_posts' => 'do_not_allow'], 'menu_icon' => 'dashicons-microphone', 'menu_position' => 5,
		'labels' => ['name' => 'בקשות להופעות', 'singular_name' => 'בקשה', 'menu_name' => 'בקשות להופעות', 'all_items' => 'כל הבקשות', 'edit_item' => 'פרטי הבקשה', 'not_found' => 'אין עדיין בקשות'],
	]);
});

add_action('rest_api_init', function () {
	register_rest_route('ps/v1', '/booking', ['methods' => 'POST', 'callback' => 'ps_rest_booking', 'permission_callback' => '__return_true']);
	register_rest_route('ps/v1', '/admin/booking/(?P<id>\d+)', ['methods' => 'POST', 'callback' => 'ps_admin_booking', 'permission_callback' => function () { return ps_is_manager(); }]);
});

function ps_rest_booking(WP_REST_Request $req) {
	$p = (array) $req->get_json_params();
	if (ps_is_bot($p)) {
		return new WP_REST_Response(['ok' => true], 200);
	}
	$lang = (isset($p['lang']) && $p['lang'] === 'en') ? 'en' : 'he';
	$raw_email = trim((string) (isset($p['email']) ? $p['email'] : ''));
	$d = [
		'kind'  => isset($p['kind']) && isset(PS_BOOK_KINDS[$p['kind']]) ? (string) $p['kind'] : '',
		'name'  => ps_text(isset($p['name']) ? $p['name'] : ''),
		'phone' => ps_text(isset($p['phone']) ? $p['phone'] : '', 30),
		'email' => sanitize_email($raw_email),
		'when'  => ps_text(isset($p['when']) ? $p['when'] : '', 100),
		'place' => ps_text(isset($p['place']) ? $p['place'] : '', 200),
		'notes' => mb_substr(sanitize_textarea_field(isset($p['notes']) ? (string) $p['notes'] : ''), 0, 1000),
		'lang'  => $lang,
	];
	$err = [];
	if ($d['kind'] === '') { $err['kind'] = 'required'; }
	if ($d['name'] === '') { $err['name'] = 'required'; }
	if (!ps_phone_ok($d['phone'])) { $err['phone'] = 'invalid'; }
	if ($raw_email !== '' && !is_email($d['email'])) { $err['email'] = 'invalid'; }
	if (empty($p['consent'])) { $err['consent'] = 'required'; }
	if ($err) {
		return ps_fail('invalid', 400, $err);
	}
	if ($req->get_param('dry_run')) {
		return new WP_REST_Response(['ok' => true, 'dry_run' => true], 200);
	}
	if (($why = ps_spam_reason([$d['name'], $d['notes']])) !== '') { // ״מקום האירוע״ יכול להיות שם של אתר — לא בודקים אותו
		ps_spam_log('booking', $d['name'], $d['email'], $why);
		return new WP_REST_Response(['ok' => true], 200);
	}
	if (ps_rate_limited('book')) {
		return ps_fail('too_many', 429);
	}

	$kind_he = PS_BOOK_KINDS[$d['kind']]['he'];
	$test = !empty($p['test']) ? '[בדיקה] ' : '';
	$id = wp_insert_post(['post_type' => 'ps_booking', 'post_status' => 'private', 'post_title' => $test . $kind_he . ' · ' . $d['name']], true);
	if (is_wp_error($id)) {
		return ps_fail('store', 500);
	}
	foreach ($d as $k => $v) {
		update_post_meta($id, '_ps_' . $k, $v);
	}
	update_post_meta($id, '_ps_status', 'new');

	// מייל לצוות — ״השב״ עונה ישר למזמין (אם השאיר מייל)
	$rows = [['מה מזמינים', $kind_he], ['שם', $d['name']], ['טלפון', $d['phone'], 'tel:' . preg_replace('/[^\d+]/', '', $d['phone'])]];
	if ($d['email'] !== '') { $rows[] = ['מייל', $d['email'], 'mailto:' . $d['email']]; }
	if ($d['when'] !== '') { $rows[] = ['מתי', $d['when']]; }
	if ($d['place'] !== '') { $rows[] = ['איזה אירוע ואיפה', $d['place']]; }
	if ($d['notes'] !== '') { $rows[] = ['הערות', $d['notes']]; }
	if ($lang === 'en') { $rows[] = ['שפת האתר', 'אנגלית']; }
	$mailed = ps_send_mail(ps_notify_list(), $test . 'בקשה חדשה מהאתר: ' . $kind_he . ' · ' . $d['name'], 'he', [
		'kicker' => 'בקשה להזמנת המקהלה' . ($test ? ' · בדיקה' : ''),
		'title' => $kind_he . ' · ' . $d['name'],
		'paras' => [$d['email'] !== '' ? '״השב״ במייל הזה עונה ישר למזמין.' : 'המזמין לא השאיר מייל — חוזרים אליו בטלפון.'],
		'rows' => $rows,
		'button' => ['לכל הבקשות באזור הניהול', home_url('/manage/')],
	], $d['email']);
	update_post_meta($id, '_ps_mailed', $mailed ? 1 : 0);

	// אישור קצר למזמין (אם השאיר מייל). שמות שנראים כמו קישור לא נכנסים — שלא ינצלו את הטופס לספאם
	if ($d['email'] !== '') {
		$he = $lang !== 'en';
		$name = ps_mail_safe($d['name']);
		$kind = PS_BOOK_KINDS[$d['kind']][$lang];
		$phone = mb_substr(preg_replace('/[^\d\-+ ]/', '', $d['phone']), 0, 20);
		ps_send_mail($d['email'], $test . ($he ? 'קיבלנו את הבקשה שלכם · מקהלת פרחי שמיים' : 'We received your request · Pirchei Shomayim Choir'), $lang, [
			'kicker' => $he ? 'מקהלת פרחי שמיים' : 'Pirchei Shomayim Choir',
			'title' => $he ? 'קיבלנו את הבקשה' : 'We received your request',
			'paras' => $he
				? [$name ? 'שלום ' . $name . ',' : 'שלום,', 'תודה שפניתם אלינו! קיבלנו את הבקשה: ' . $kind . '.', 'צוות המקהלה יחזור אליכם בהקדם בטלפון ' . $phone . '.']
				: [$name ? 'Hello ' . $name . ',' : 'Hello,', 'Thank you for reaching out! We received your request: ' . $kind . '.', 'The choir team will call you soon at ' . $phone . '.'],
			'note' => $he ? 'שאלה? השיבו למייל הזה ונחזור אליכם.' : 'A question? Reply to this email and we’ll get back to you.',
			'button' => [$he ? 'ובינתיים — לשירים של המקהלה' : 'Meanwhile — listen to the choir', home_url($he ? '/songs/' : '/en/songs/')],
		], PS_PUBLIC_EMAIL);
	}
	return new WP_REST_Response(['ok' => true], 200);
}

function ps_admin_booking_row($p) {
	$m = function ($k) use ($p) { return (string) get_post_meta($p->ID, '_ps_' . $k, true); };
	return [
		'id' => $p->ID, 'date' => get_post_time('c', true, $p), 'test' => ps_is_test_title($p->post_title),
		'kind' => $m('kind'), 'name' => $m('name'), 'phone' => $m('phone'), 'email' => $m('email'), 'when' => $m('when'),
		'place' => $m('place'), 'notes' => $m('notes'), 'lang' => $m('lang'), 'status' => $m('status') === 'done' ? 'done' : 'new',
	];
}

function ps_admin_bookings() {
	return array_map('ps_admin_booking_row', get_posts(['post_type' => 'ps_booking', 'post_status' => 'private', 'numberposts' => 300, 'orderby' => 'date', 'order' => 'DESC']));
}

/** סימון ״טופל״ / ״חדש״, או מחיקה */
function ps_admin_booking(WP_REST_Request $req) {
	$id = (int) $req['id'];
	if (get_post_type($id) !== 'ps_booking') {
		return ps_private(ps_fail('not_found', 404));
	}
	$p = (array) $req->get_json_params();
	if (!empty($p['delete'])) {
		wp_delete_post($id, true);
		return ps_admin_ok(['deleted' => $id]);
	}
	if (isset($p['status'])) {
		update_post_meta($id, '_ps_status', $p['status'] === 'done' ? 'done' : 'new');
	}
	return ps_admin_ok(['item' => ps_admin_booking_row(get_post($id))]);
}
