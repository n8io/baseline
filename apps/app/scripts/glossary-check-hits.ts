// glossary-check's hits: the words an added line uses that the glossaries rule out.
import {
	type GlossaryAlias,
	type GlossaryLanguage,
	glossaryTermsRead,
	wordPattern,
} from "./glossary-check-language.ts";
import {
	glossaryFileIsSkipped,
	glossaryProseLines,
	kindValuePattern,
} from "./glossary-check-prose.ts";
import { prSizeExcluded } from "./pr-size-excluded.ts";
import { fileIsCode } from "./template-render-scan.ts";

// `context` is set when the word is another context's term rather than an alias.
type GlossaryHit = GlossaryAlias & {
	context?: string;
	file: string;
	line: number;
};

// The added lines of a unified diff, with their file and line number in the new version.
export const glossaryDiffAddedLines = (
	diff: string,
): { file: string; line: number; text: string }[] => {
	const added: { file: string; line: number; text: string }[] = [];
	let file: string | undefined;
	let line = 0;
	for (const row of diff.split("\n")) {
		if (row.startsWith("+++ ")) {
			file =
				row === "+++ /dev/null" ? undefined : row.replace(/^\+\+\+ b\//, "");
			continue;
		}
		const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
		if (hunk?.[1] !== undefined) {
			line = Number(hunk[1]);
			continue;
		}
		if (file === undefined) continue;
		if (row.startsWith("+")) {
			added.push({ file, line, text: row.slice(1) });
			line++;
		} else if (row.startsWith(" ")) {
			line++;
		}
	}
	return added;
};

// The files a diff creates: their old side is /dev/null.
const diffNewFiles = (diff: string): Set<string> => {
	const created = new Set<string>();
	let old: string | undefined;
	for (const row of diff.split("\n")) {
		if (row.startsWith("--- ")) old = row;
		else if (row.startsWith("+++ b/") && old === "--- /dev/null") {
			created.add(row.slice("+++ b/".length));
		}
	}
	return created;
};

// Output a generator wrote, so no one chose its words: what the pull request size leaves out
// (the SDK client, env.d.ts), and a new file named for a Model of its context, which
// model-create copies from the Template's foo. Models are the `**Term**:` entries of the
// context's CONTEXT.md, in kebab case ("Invoice line" is invoice-line-*.ts).
const generatedFileIs = ({
	created,
	file,
	textRead,
}: {
	created: Set<string>;
	file: string;
	textRead: (file: string) => string;
}): boolean => {
	if (prSizeExcluded.test(file.replace(/^apps\/app\//, ""))) return true;
	if (!created.has(file)) return false;
	const [, folder = "", name = ""] =
		/^(.*src\/contexts\/[^/]+)\/(?:.+\/)?([^/]+)$/.exec(file) ?? [];
	if (folder === "") return false;
	let glossary: string;
	try {
		glossary = textRead(`${folder}/CONTEXT.md`);
	} catch {
		return false;
	}
	return glossaryTermsRead(glossary).some((term) => {
		const kebab = term.toLowerCase().replaceAll(/\W+/g, "-");
		return name === `${kebab}.ts` || name.startsWith(`${kebab}-`);
	});
};

type LanguagePatterns = {
	aliases: (GlossaryAlias & { pattern: RegExp })[];
	// Longest first: blanked in turn, and a hit when the word is another context's.
	words: { context?: string; pattern: RegExp; term: string }[];
};

const languagePatterns = (language: GlossaryLanguage): LanguagePatterns => ({
	aliases: language.aliases.map((a) => ({
		...a,
		pattern: wordPattern({ word: a.alias }),
	})),
	words: [
		...language.terms.map((term) => ({
			// "Event keys" is the term "Event key", not an alias "Event".
			pattern: new RegExp(
				`(?<![\\w-])${RegExp.escape(term)}(?:e?s)?(?![\\w-])`,
				"gi",
			),
			term,
		})),
		...language.foreign.map(({ context, term }) => ({
			context,
			pattern: wordPattern({ global: "g", plural: "(?:e?s)?", word: term }),
			term,
		})),
	].sort((a, b) => b.term.length - a.term.length),
});

export const glossaryHitsFind = ({
	diff,
	languageOf,
	textRead,
}: {
	diff: string;
	languageOf: (file: string) => GlossaryLanguage;
	textRead: (file: string) => string;
}): GlossaryHit[] => {
	const compiled = new Map<GlossaryLanguage, LanguagePatterns>();
	const hits: GlossaryHit[] = [];
	const proses = new Map<string, string[] | null>();
	const created = diffNewFiles(diff);
	for (const added of glossaryDiffAddedLines(diff)) {
		// The glossaries and the map name every alias and term on purpose.
		if (glossaryFileIsSkipped(added.file)) continue;
		if (generatedFileIs({ created, file: added.file, textRead })) continue;
		let prose = added.text;
		if (fileIsCode(added.file)) {
			let lines = proses.get(added.file);
			if (lines === undefined) {
				// A file that cannot be read (a renamed path prefix, a deleted file) is skipped alone.
				try {
					lines = glossaryProseLines({
						file: added.file,
						text: textRead(added.file),
					});
				} catch {
					lines = null;
				}
				proses.set(added.file, lines);
			}
			if (lines === null) continue;
			prose = lines[added.line - 1] ?? "";
		} else {
			// A text file line quoting code (`kind: "client"`) skips the `kind:` value, as code does.
			prose = prose.replace(kindValuePattern, (value) =>
				" ".repeat(value.length),
			);
		}
		const language = languageOf(added.file);
		let patterns = compiled.get(language);
		if (patterns === undefined) {
			patterns = languagePatterns(language);
			compiled.set(language, patterns);
		}
		const at = { file: added.file, line: added.line };
		for (const { context, pattern, term } of patterns.words) {
			prose = prose.replace(pattern, (word) => {
				if (context !== undefined) {
					hits.push({ ...at, alias: word, context, term });
				}
				return " ".repeat(word.length);
			});
		}
		for (const { alias, term, pattern } of patterns.aliases) {
			if (pattern.test(prose)) hits.push({ ...at, alias, term });
		}
	}
	return hits;
};

export const glossaryHitFormat = (
	hit: GlossaryHit,
	actions: boolean,
): string => {
	const message =
		hit.context === undefined
			? `"${hit.alias}" is an alias of "${hit.term}"`
			: `"${hit.alias}" is a term of the ${hit.context} context`;
	return actions
		? `::warning file=${hit.file},line=${hit.line}::${message}`
		: `${hit.file}:${hit.line}: ${message}`;
};
