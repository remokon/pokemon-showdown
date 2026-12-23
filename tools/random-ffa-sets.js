/**
 * Generates [Gen 9] Free-For-All Random Battle teams and saves them locally,
 * then lets you extract per-species set statistics (items / moves / tera type)
 * from what was saved.
 *
 * Usage:
 *   node tools/random-ffa-sets.js generate --num <N> --out <file>
 *   node tools/random-ffa-sets.js extract --in <file> --species <species> --mode <0|1|2>
 *
 * Requires the project to be built first (`node build`).
 */
'use strict';

const fs = require('fs');
const readline = require('readline');

const { Teams } = require('../dist/sim');
const { Dex } = require('../dist/sim/dex');

const FORMAT = 'gen9freeforallrandombattle';
const MODE_NAMES = { '0': 'Items', '1': 'Moves', '2': 'Tera Type' };

function usage() {
	console.log(`Usage:
  node tools/random-ffa-sets.js generate --num <N> --out <file>
      Generates <N> random FFA teams and appends them to <file> (JSON Lines).
      Defaults: --num 10000 --out ffa-teams.jsonl

  node tools/random-ffa-sets.js extract --in <file> --species <species> --mode <0|1|2>
      Scans teams previously saved in <file> for <species> and tallies:
        mode 0 = Items
        mode 1 = Moves
        mode 2 = Tera Types
      Defaults: --in ffa-teams.jsonl
`);
}

function parseArgs(argv) {
	const args = {};
	for (let i = 0; i < argv.length; i++) {
		if (!argv[i].startsWith('--')) continue;
		const key = argv[i].slice(2);
		const next = argv[i + 1];
		if (next === undefined || next.startsWith('--')) {
			args[key] = true;
		} else {
			args[key] = next;
			i++;
		}
	}
	return args;
}

function generate(args) {
	const num = parseInt(args.num, 10) || 10000;
	const out = args.out || 'ffa-teams.jsonl';

	const format = Dex.formats.get(FORMAT);
	const generator = Teams.getGenerator(format);

	const stream = fs.createWriteStream(out, { flags: 'a' });
	const start = Date.now();
	for (let i = 1; i <= num; i++) {
		stream.write(JSON.stringify(generator.getTeam()) + '\n');
		if (i % 2000 === 0) console.error(`  generated ${i}/${num}...`);
	}
	stream.end(() => {
		console.log(`Wrote ${num} teams to ${out} in ${Date.now() - start}ms`);
	});
}

function bump(map, key) {
	map.set(key, (map.get(key) || 0) + 1);
}

function printHistogram(title, counts, total) {
	const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
	console.log(`\n${title} (n=${total}):`);
	for (const [name, count] of rows) {
		const pct = ((count / total) * 100).toFixed(1);
		console.log(`  ${pct.padStart(5)}%  ${String(count).padStart(6)}  ${name}`);
	}
}

async function extract(args) {
	const inFile = args.in || 'ffa-teams.jsonl';
	const mode = String(args.mode);
	if (!args.species || !MODE_NAMES[mode]) {
		usage();
		process.exit(1);
	}
	const target = Dex.species.get(args.species);
	if (!target.exists) {
		console.error(`Unknown species: ${args.species}`);
		process.exit(1);
	}

	let teamsScanned = 0;
	let occurrences = 0;
	const roleCounts = new Map();
	const abilityCounts = new Map();
	const itemCounts = new Map();
	const teraCounts = new Map();
	const moveCounts = new Map();
	const comboCounts = new Map();

	const rl = readline.createInterface({ input: fs.createReadStream(inFile) });
	for await (const line of rl) {
		if (!line.trim()) continue;
		teamsScanned++;
		const team = JSON.parse(line);
		for (const mon of team) {
			if (Dex.species.get(mon.species).id !== target.id) continue;
			occurrences++;
			bump(roleCounts, mon.role);
			bump(abilityCounts, mon.ability);
			bump(itemCounts, mon.item);
			bump(teraCounts, mon.teraType);
			for (const move of mon.moves) bump(moveCounts, move);
			bump(comboCounts, [...mon.moves].sort().join(' / '));
		}
	}

	const pct = teamsScanned ? ((occurrences / teamsScanned) * 100).toFixed(2) : '0.00';
	console.log(`Scanned ${teamsScanned} teams from ${inFile}; found ${target.name} ${occurrences} times (${pct}% of teams).`);
	if (!occurrences) return;

	printHistogram('Role', roleCounts, occurrences);
	printHistogram('Ability', abilityCounts, occurrences);
	if (mode === '0') printHistogram('Item', itemCounts, occurrences);
	if (mode === '1') {
		printHistogram('Move usage', moveCounts, occurrences);
		printHistogram('Full movesets', comboCounts, occurrences);
	}
	if (mode === '2') printHistogram('Tera Type', teraCounts, occurrences);
}

const command = process.argv[2];
const args = parseArgs(process.argv.slice(3));

if (command === 'generate') {
	generate(args);
} else if (command === 'extract') {
	extract(args).catch(err => {
		console.error(err);
		process.exit(1);
	});
} else {
	usage();
	process.exit(command ? 1 : 0);
}
