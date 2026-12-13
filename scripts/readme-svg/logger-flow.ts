// The logger README's diagram: three calls go through the level gate, the credential redaction and
// the safe error shape, and leave as JSON lines on stdout. The error listener path is in
// error-tracking-report.ts, so it is only named here.
import { svgKit } from "./parts/svg-kit.ts";

const theme = svgKit.themes.blueprint;
const width = 880;
const height = 400;
const period = 9;
const cardTop = 92;
const callX = 40;
const callWidth = 330;
const outX = 470;
const outWidth = 370;

const calls = [
	'logger.info({ authorization, port }, "Up")',
	"logger.debug({ port })",
	"logger.error({ err })",
];
const outLines = [
	'{"level":30,"port":3000,',
	' "authorization":"[Redacted]","msg":"Up",',
	' "trace_id":"4bf92f35…","span_id":"00f067aa…"}',
	'{"level":50,"err":{"type":"DatabaseError",',
	' "code":"23505","stack":"at …"},"msg":"DatabaseError"}',
];
const stages = ["level gate", "redact", "safe err"];

const fade = (name: string, at: number) =>
	`@keyframes ${name}{0%,${svgKit.keyframePercent(at, period)}{opacity:0}${svgKit.keyframePercent(at + 0.4, period)},${svgKit.keyframePercent(8.4, period)}{opacity:1}${svgKit.keyframePercent(8.8, period)},100%{opacity:0}}.${name}{animation:${name} ${period}s linear infinite}`;

const strike = `@keyframes strike{0%,${svgKit.keyframePercent(2.2, period)}{transform:scaleX(0)}${svgKit.keyframePercent(2.8, period)},${svgKit.keyframePercent(8.4, period)}{transform:scaleX(1)}${svgKit.keyframePercent(8.8, period)},100%{transform:scaleX(0)}}.strike{transform-box:fill-box;transform-origin:left;animation:strike ${period}s linear infinite}`;

const callsHeight = 150;
const path = `M${callX + callWidth} ${cardTop + callsHeight / 2} H${outX}`;

export default svgKit.document({
	body: [
		svgKit.grid({ height, theme, width }),
		svgKit.text({
			className: "display",
			fontSize: 15,
			text: "A log call: filtered by level, redacted, one JSON line",
			weight: 700,
			x: 40,
			y: 44,
		}),
		svgKit.text({
			className: "mono dim",
			fontSize: 12,
			text: "At the default info level the debug call writes nothing.",
			x: 40,
			y: 68,
		}),
		`<rect x="${callX}" y="${cardTop}" width="${callWidth}" height="${callsHeight}" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.accent}" stroke-width="1.5"/>`,
		...calls.map((call, index) =>
			svgKit.text({
				className: index === 1 ? "mono dim" : "mono",
				fontSize: 11.5,
				text: call,
				x: callX + 14,
				y: cardTop + 34 + index * 44,
			}),
		),
		`<rect class="strike" x="${callX + 14}" y="${cardTop + 78}" width="190" height="1.5" fill="${theme.fail}"/>`,
		...stages.map((stage, index) =>
			svgKit.box({
				fontSize: 11,
				height: 28,
				label: stage,
				theme,
				width: 100,
				x: callX + callWidth + 10,
				y: cardTop + 6 + index * 50,
			}),
		),
		`<path d="${path}" fill="none" stroke="${theme.line}" stroke-width="1.5" stroke-dasharray="4 5"/>`,
		`<rect x="${outX}" y="${cardTop}" width="${outWidth}" height="${callsHeight}" rx="${theme.radius}" fill="${theme.panel}" stroke="${theme.line}" stroke-width="1.5"/>`,
		svgKit.text({
			className: "mono accent",
			fontSize: 11,
			text: "stdout",
			x: outX + 14,
			y: cardTop + 20,
		}),
		...outLines.map((line, index) =>
			svgKit.text({
				className: `mono out${index < 3 ? 0 : 1}`,
				fontSize: 11,
				text: line,
				x: outX + 14,
				y: cardTop + 44 + index * 20,
			}),
		),
		svgKit.movingDot({
			color: theme.accent,
			end: 0.3,
			path,
			period,
			radius: 6,
			start: 0.15,
		}),
		svgKit.text({
			className: "mono dim",
			fontSize: 12,
			text: "Credential fields (authorization, cookie, password, token …) log as [Redacted].",
			x: 40,
			y: height - 80,
		}),
		svgKit.text({
			className: "mono dim",
			fontSize: 12,
			text: "An error leaves as class, code, constraint and frames; msg is its class name.",
			x: 40,
			y: height - 56,
		}),
		svgKit.text({
			className: "mono dim",
			fontSize: 12,
			text: "With telemetry preloaded, trace_id and span_id join the line.",
			x: 40,
			y: height - 32,
		}),
	].join("\n"),
	height,
	motionCss: `${strike}\n${fade("out0", 2.8)}\n${fade("out1", 4.4)}`,
	theme,
	title:
		"Three logger calls: the info call is written with its authorization field shown as [Redacted] and a trace id, the debug call is dropped at the default info level, and the error call is written as its class, code and frames with its class name as the message",
	width,
});
