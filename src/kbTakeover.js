// kbTakeover.js — Build step 1: Push takeover test.
// Finds Push via the Live API, grabs the pad grid, one encoder group, the lower
// display buttons and Delete, lights a pad and reports every press/turn.
// Releases everything when the device's track loses focus or the device is removed.
//
// ES5 on purpose: runs in both [js] (Max 8) and [v8] (Max 9).

autowatch = 1;
inlets = 1;
outlets = 2; // 0: status text, 1: last event text

// ---------- state ----------
var surface = null;        // LiveAPI on the Push control surface
var surfaceIndex = -1;
var controls = {};         // role -> { name, id, api }
var grabbed = false;
var enabled = 1;           // "Takeover" toggle
var followFocus = 1;       // only grab while this device's track is selected
var focused = false;
var padColor = 5;          // Push palette index used for lit pads
var litPads = {};          // "x,y" -> true
var thisTrackId = 0;
var selObserver = null;
var initialised = false;

// Control-name candidates. The takeover test prints the real names so these
// can be pinned down on hardware.
var ROLE_MATCHERS = {
	matrix:   { exact: ["Button_Matrix"], re: /button_matrix/i },
	deleteBtn:{ exact: ["Delete_Button"], re: /delete/i },
	display:  { exact: ["Track_State_Buttons", "Lower_Track_Buttons", "Track_Select_Buttons"], re: /track.*buttons/i },
	// Push 3 (from hardware dump): the 8 encoders are "Track_Controls",
	// their touch sensors "Track_Control_Touches".
	encoders: { exact: ["Track_Controls"], re: /^Track_Controls?$/i },
	touches:  { exact: ["Track_Control_Touches"], re: /^Track_Control_Touches$/i }
};

// ---------- deferred work queue ----------
// Live refuses model changes made from inside an observer callback, so every
// grab/release/send_value goes through a Task that runs on the next tick.
var queue = [];
var runner = new Task(drainQueue, this);
function defer(fn) {
	queue.push(fn);
	runner.schedule(0);
}
function drainQueue() {
	var q = queue;
	queue = [];
	for (var i = 0; i < q.length; i++) {
		try { q[i](); } catch (e) { post("kbTakeover error: " + e + "\n"); }
	}
}

// ---------- entry points ----------
function bang() { // from [live.thisdevice]
	init();
}

function rescan() {
	release();
	init();
}

function enable(v) {
	enabled = v ? 1 : 0;
	if (initialised) defer(updateGrab);
}

function autofocus(v) {
	followFocus = v ? 1 : 0;
	if (initialised) defer(updateGrab);
}

function color(v) {
	padColor = Math.max(0, Math.min(127, v | 0));
	if (grabbed) defer(repaintPads);
}

function dump() {
	if (!surface) { post("kbTakeover: no Push found\n"); return; }
	var names = getControlNames();
	post("kbTakeover: " + names.length + " controls on " + surface.type + ":\n");
	for (var i = 0; i < names.length; i++) post("  " + names[i] + "\n");
}

function notifydeleted() { // device removed or patch closed
	release();
	if (selObserver) selObserver.property = "";
}

// ---------- setup ----------
function init() {
	initialised = true;
	findPush();
	if (!surface) {
		status("No Push found — is Push set as a control surface?");
		return;
	}
	dump();
	resolveControls();
	setupFocus();
	defer(updateGrab);
}

function findPush() {
	// Push itself first (Push / Push2 / Push 3), else any "push" type that
	// isn't a hack: push-hack's "PushHack" Remote Script must not win.
	surface = null;
	surfaceIndex = -1;
	var loose = null, looseIndex = -1;
	for (var i = 0; i < 8; i++) {
		var api = new LiveAPI("control_surfaces " + i);
		if (!api || api.id == 0) continue;
		var t = String(api.type);
		post("kbTakeover: control_surfaces " + i + " = " + t + "\n");
		if (surface === null && /^push\s*[23]?$/i.test(t)) {
			surface = api;
			surfaceIndex = i;
		} else if (loose === null && /push/i.test(t) && !/hack/i.test(t)) {
			loose = api;
			looseIndex = i;
		}
	}
	if (surface === null && loose !== null) { surface = loose; surfaceIndex = looseIndex; }
	if (surface) post("kbTakeover: using control_surfaces " + surfaceIndex + " (" + surface.type + ")\n");
}

function getControlNames() {
	var res = surface.call("get_control_names");
	var flat = flatten(res);
	var names = [];
	for (var i = 0; i < flat.length; i++) {
		var s = String(flat[i]);
		// Live returns: control_names <count> control <name> control <name> ... done
		if (s === "control_names" || s === "control" || s === "done" || s === "") continue;
		if (i <= 1 && /^\d+$/.test(s)) continue;
		names.push(s);
	}
	return names;
}

function resolveControls() {
	controls = {};
	var names = getControlNames();
	for (var role in ROLE_MATCHERS) {
		var name = pickName(names, ROLE_MATCHERS[role]);
		if (!name) { post("kbTakeover: no control found for " + role + "\n"); continue; }
		var id = toId(surface.call("get_control", name));
		if (!id) { post("kbTakeover: get_control " + name + " returned no id\n"); continue; }
		controls[role] = { name: name, id: id, api: null };
		post("kbTakeover: " + role + " -> " + name + " (id " + id + ")\n");
	}
}

function pickName(names, m) {
	var i, j;
	for (j = 0; j < m.exact.length; j++)
		for (i = 0; i < names.length; i++)
			if (names[i] === m.exact[j]) return names[i];
	for (i = 0; i < names.length; i++) {
		if (m.re.test(names[i]) && !(m.exclude && m.exclude.test(names[i]))) return names[i];
	}
	return null;
}

function setupFocus() {
	var track = new LiveAPI("this_device canonical_parent");
	thisTrackId = track ? Number(track.id) : 0;
	if (selObserver) selObserver.property = "";
	selObserver = new LiveAPI(onSelectedTrack, "live_set view");
	selObserver.property = "selected_track";
	var cur = toId(selObserver.get("selected_track"));
	focused = (cur === thisTrackId);
}

function onSelectedTrack(args) {
	var a = flatten(args);
	if (a[0] !== "selected_track") return;
	var id = Number(a[a.length - 1]);
	var was = focused;
	focused = (id === thisTrackId);
	if (was !== focused) defer(updateGrab);
}

// ---------- grab / release ----------
function updateGrab() {
	var want = surface && enabled && (!followFocus || focused);
	if (want && !grabbed) grab();
	else if (!want && grabbed) release();
	else showStatus();
}

function grab() {
	for (var role in controls) {
		var c = controls[role];
		surface.call("grab_control", "id", c.id);
		c.api = new LiveAPI(makeHandler(role), "id " + c.id);
		c.api.property = "value";
	}
	grabbed = true;
	litPads = {};
	litPads["0,0"] = true; // "lights one pad"
	repaintPads();
	showStatus();
	post("kbTakeover: grabbed\n");
}

function release() {
	if (!grabbed || !surface) { grabbed = false; return; }
	for (var role in controls) {
		var c = controls[role];
		if (c.api) { c.api.property = ""; c.api = null; }
		try { surface.call("release_control", "id", c.id); } catch (e) {}
	}
	grabbed = false;
	showStatus();
	post("kbTakeover: released\n");
}

// ---------- pads ----------
function repaintPads() {
	var m = controls.matrix;
	if (!m || !grabbed) return;
	var mapi = new LiveAPI("id " + m.id);
	for (var y = 0; y < 8; y++)
		for (var x = 0; x < 8; x++)
			mapi.call("send_value", x, y, litPads[x + "," + y] ? padColor : 0);
}

function setPad(x, y, on) {
	var m = controls.matrix;
	if (!m || !grabbed) return;
	if (on) litPads[x + "," + y] = true; else delete litPads[x + "," + y];
	new LiveAPI("id " + m.id).call("send_value", x, y, on ? padColor : 0);
}

// ---------- input handling ----------
function makeHandler(role) {
	return function (args) {
		var a = flatten(args);
		if (a[0] !== "value") return; // initial "id N" notification
		var v = a.slice(1);
		event(role, v);
		if (role === "matrix" && v.length >= 3) {
			var vel = Number(v[0]), x = Number(v[1]), y = Number(v[2]);
			if (vel > 0) {
				var key = x + "," + y;
				var on = !litPads[key];
				defer(function () { setPad(x, y, on); });
			}
		}
	};
}

function event(role, v) {
	var name = controls[role] ? controls[role].name : role;
	var text = role + " " + v.join(" ");
	post("kbTakeover: " + name + " " + v.join(" ") + "\n");
	outlet(1, text);
}

// ---------- status ----------
function showStatus() {
	if (!surface) { status("No Push found"); return; }
	var parts = [String(surface.type)];
	parts.push(grabbed ? "GRABBED" : "released");
	if (!enabled) parts.push("(takeover off)");
	else if (followFocus && !focused) parts.push("(track not selected)");
	var missing = [];
	for (var r in ROLE_MATCHERS) if (!controls[r]) missing.push(r);
	if (missing.length) parts.push("missing: " + missing.join(","));
	status(parts.join(" · "));
}

function status(s) { outlet(0, s); }

// ---------- helpers ----------
function flatten(x) {
	if (x === undefined || x === null) return [];
	if (!(x instanceof Array)) {
		var s = String(x);
		return s.indexOf(" ") >= 0 ? s.split(" ") : [x];
	}
	var out = [];
	for (var i = 0; i < x.length; i++) out = out.concat(flatten(x[i]));
	return out;
}

function toId(res) {
	var a = flatten(res);
	for (var i = 0; i < a.length; i++) {
		if (a[i] === "id" && i + 1 < a.length) return Number(a[i + 1]);
	}
	var n = Number(a[a.length - 1]);
	return isNaN(n) ? 0 : n;
}
