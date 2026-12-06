// Emit blind, machine-readable findings. A checker or file error exits nonzero.
import { readFileSync } from 'node:fs';
import { checkAuditReport } from '../../tools/check-audit-report.mjs';

const answer = readFileSync(process.argv[2], 'utf8');
console.log(JSON.stringify({ errors: checkAuditReport(answer) }, null, 2));
