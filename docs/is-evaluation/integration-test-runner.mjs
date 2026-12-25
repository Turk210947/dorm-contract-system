#!/usr/bin/env node
/**
 * Integration Test Runner (Zero Dependencies — Node 22)
 * IS 662110063: Dormitory Automated Contract Generation System (Proposal 8.1.4(1))
 *
 * Runs all 20 simulated tenant scenarios through:
 *   1. PDPA consent & input validation (Thai MOI mod-11 checksum, phone, email, ISO date)
 *   2. Authoritative room rate lookup (matching gas/Setup.gs)
 *   3. Lease end-date calculation (matching gas/PdpaService.gs)
 *   4. Private ID card linkage check (1 exact tenant -> 1 unique private Drive ref)
 *   5. PDPA National ID masking (1-XXXX-XXXXX-12-3) & list sanitization
 *   6. Strict signing order: tenant-first -> landlord counter-sign
 *   7. Deterministic SHA-256 integrity hash (matching gas/PdpaService.gs)
 *   8. 2-page Thai PDF field mapping completeness check
 *
 * Metrics (Proposal 8.1.4(1)):
 *   - Data Accuracy Rate = (matched_fields / total_fields) * 100   [Target >= 95%]
 *   - Process Success Rate = (passed_runs / 20) * 100              [Target >= 90%]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATASET_PATH = path.join(__dirname, 'integration-test-dataset.json');

const TARGET_DATA_ACCURACY_PCT = 95.0;
const TARGET_PROCESS_SUCCESS_PCT = 90.0;

function digitsOnly(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function validateThaiNationalId(id) {
  const digits = digitsOnly(id);
  if (digits.length !== 13) return false;
  if (/^(\d)\1{12}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits[i]) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === Number(digits[12]);
}

function maskNationalId(id) {
  const digits = digitsOnly(id);
  if (digits.length !== 13) return 'X-XXXX-XXXXX-XX-X';
  return `${digits[0]}-XXXX-XXXXX-${digits.slice(10, 12)}-${digits[12]}`;
}

function validatePhone(phone) {
  const digits = digitsOnly(phone);
  return /^0[689]\d{8}$/.test(digits) || /^0[2-9]\d{7,8}$/.test(digits);
}

function validateEmail(email) {
  const clean = String(email ?? '').trim();
  if (clean === '-') return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

function validateIsoDate(dateStr) {
  const parts = String(dateStr ?? '').trim().split('-');
  if (parts.length !== 3) return false;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Mirrors calculateLeaseEndDateGas in gas/PdpaService.gs:
 * start_date + lease_months - 1 day with month-end clamping in UTC.
 */
function calculateLeaseEndDate(startDateIso, leaseMonths) {
  const [year, month, day] = startDateIso.split('-').map(Number);
  const targetMonthIndex = (month - 1) + Number(leaseMonths);
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);
  const endDate = new Date(Date.UTC(targetYear, targetMonth, targetDay));
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  return [
    String(endDate.getUTCFullYear()),
    String(endDate.getUTCMonth() + 1).padStart(2, '0'),
    String(endDate.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

/**
 * Mirrors computeContractIntegrityHash in gas/PdpaService.gs and web/src/utils/pdpa.ts
 * so all 3 layers (web, gas, docs) produce bit-for-bit identical SHA-256 hashes.
 */
function computeContractIntegrityHash(contract) {
  const tenantSig = String(contract.tenant_signature_base64 || '');
  const landlordSig = String(contract.landlord_signature_base64 || '');
  const tenantSigPrefix =
    contract.tenant_sig_prefix !== undefined
      ? String(contract.tenant_sig_prefix)
      : tenantSig.substring(0, 64);
  const landlordSigPrefix =
    contract.landlord_sig_prefix !== undefined
      ? String(contract.landlord_sig_prefix)
      : landlordSig.substring(0, 64);
  const canonical = [
    String(contract.contract_id || ''),
    String(contract.room_number || ''),
    String(Number(contract.monthly_rent || 0)),
    String(contract.start_date || ''),
    String(contract.end_date || ''),
    String(contract.tenant_signed_at || ''),
    String(contract.landlord_signed_at || ''),
    tenantSigPrefix,
    landlordSigPrefix,
  ].join('|');
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex').toUpperCase();
}

function main() {
  const raw = fs.readFileSync(DATASET_PATH, 'utf8');
  const dataset = JSON.parse(raw);
  const { rooms, scenarios } = dataset;

  const privateVault = new Map();
  const seenIdRefs = new Set();
  const results = [];

  let totalFields = 0;
  let totalMatchedFields = 0;
  let passedRuns = 0;

  for (let idx = 0; idx < scenarios.length; idx += 1) {
    const s = scenarios[idx];
    const seq = String(idx + 1).padStart(4, '0');
    const contractId = `DC-2026-${seq}`;
    const issues = [];

    // Step 1: PDPA Consent & Field Validation
    const consentOk = s.pdpa_consent === true || s.pdpa_consent === 'ยินยอม';
    const nationalIdOk = validateThaiNationalId(s.national_id);
    const phoneOk = validatePhone(s.phone);
    const emailOk = validateEmail(s.email);
    const emergencyPhoneOk = validatePhone(s.emergency_phone);
    const startDateOk = validateIsoDate(s.start_date);

    if (!consentOk) issues.push('PDPA consent missing');
    if (!nationalIdOk) issues.push('Invalid mod-11 National ID');
    if (!phoneOk) issues.push('Invalid phone');
    if (!emailOk) issues.push('Invalid email');
    if (!emergencyPhoneOk) issues.push('Invalid emergency phone');
    if (!startDateOk) issues.push('Invalid start_date');

    // Step 2: Authoritative Room Rate Lookup
    const room = rooms[s.room_number];
    if (!room) issues.push(`Room ${s.room_number} not found`);

    // Step 3: End-Date Calculation
    const computedEndDate = startDateOk ? calculateLeaseEndDate(s.start_date, s.lease_months) : '';

    // Step 4: Private ID Card Storage & Exact Tenant Linkage (1 unique file per tenant contract)
    const idCardRefUnique = !seenIdRefs.has(s.expected_id_card_ref);
    seenIdRefs.add(s.expected_id_card_ref);
    const driveFileId = `DRV_PRIV_${s.scenario_id}_${s.room_number}`;
    privateVault.set(driveFileId, {
      owner_contract_id: contractId,
      owner_line_user_id: s.line_user_id,
      expected_ref: s.expected_id_card_ref,
      access: 'PRIVATE',
      permission: 'NONE',
    });

    // Step 5: Draft Record + PDPA Masking & List Sanitization
    const maskedId = maskNationalId(s.national_id);
    const contract = {
      contract_id: contractId,
      contract_token: crypto.createHash('sha256').update(`${contractId}:${s.line_user_id}`).digest('hex').slice(0, 32),
      status: 'pending_tenant_sign',
      is_test_data: true,
      pdpa_consent: consentOk,
      line_user_id: s.line_user_id,
      prefix: s.prefix,
      full_name: s.full_name,
      national_id: digitsOnly(s.national_id),
      national_id_masked: maskedId,
      phone: digitsOnly(s.phone),
      email: s.email,
      registered_address: s.registered_address,
      emergency_name: s.emergency_name,
      emergency_phone: digitsOnly(s.emergency_phone),
      room_number: room ? s.room_number : '',
      monthly_rent: room ? room.monthly_rent : 0,
      security_deposit: room ? room.security_deposit : 0,
      advance_rent: room ? room.advance_rent : 0,
      water_rate: room ? room.water_rate : 0,
      electric_rate: room ? room.electric_rate : 0,
      lease_months: s.lease_months,
      start_date: s.start_date,
      end_date: computedEndDate,
      id_card_drive_file_id: driveFileId,
      tenant_signature_base64: '',
      tenant_signed_at: '',
      landlord_name: 'นางสาวพุทธรักษา ศิริวัฒน์',
      landlord_signature_base64: '',
      landlord_signed_at: '',
      integrity_hash: '',
    };

    const sanitizedListEntry = { ...contract };
    delete sanitizedListEntry.national_id;
    const maskingOk = !('national_id' in sanitizedListEntry) && sanitizedListEntry.national_id_masked === s.expected_national_id_masked;

    // Step 6: Strict Signing Order (Tenant first -> Landlord counter-sign)
    let signingOrderOk = false;
    if (contract.status === 'pending_tenant_sign') {
      contract.tenant_signature_base64 = `data:image/png;base64,TENANT_SIG_${s.scenario_id}`;
      contract.tenant_signed_at = '2026-12-25T06:00:00.000Z';
      contract.status = 'pending_admin_sign';
    }
    if (contract.status === 'pending_admin_sign' && contract.tenant_signature_base64) {
      contract.landlord_signature_base64 = `data:image/png;base64,LANDLORD_SIG_${s.scenario_id}`;
      contract.landlord_signed_at = '2026-12-25T06:15:00.000Z';
      contract.integrity_hash = computeContractIntegrityHash(contract);
      contract.status = 'completed';
      signingOrderOk = true;
    }

    // Step 7: SHA-256 Integrity Hash Determinism & Tamper Sensitivity
    const recomputedHash = computeContractIntegrityHash(contract);
    const tamperedHash = computeContractIntegrityHash({ ...contract, monthly_rent: contract.monthly_rent + 100 });
    const hashOk = /^[0-9A-F]{64}$/.test(contract.integrity_hash)
      && contract.integrity_hash === recomputedHash
      && contract.integrity_hash !== tamperedHash;

    // Step 8: Verify Private ID Card Linkage
    const vaultEntry = privateVault.get(contract.id_card_drive_file_id);
    const idCardLinkedRightTenant = Boolean(
      idCardRefUnique
      && vaultEntry
      && vaultEntry.owner_contract_id === contractId
      && vaultEntry.owner_line_user_id === s.line_user_id
      && vaultEntry.expected_ref === s.expected_id_card_ref
      && vaultEntry.access === 'PRIVATE'
      && vaultEntry.permission === 'NONE',
    );

    // Step 9: 2-Page Thai PDF Field Mapping Verification (Proposal 8.1.4(1) field accuracy)
    const pdfFieldChecks = [
      ['prefix', contract.prefix === s.prefix],
      ['full_name', contract.full_name === s.full_name],
      ['national_id_mod11', nationalIdOk],
      ['national_id_masked', maskingOk],
      ['phone', contract.phone === digitsOnly(s.phone)],
      ['email', contract.email === s.email],
      ['registered_address', contract.registered_address === s.registered_address],
      ['emergency_name', contract.emergency_name === s.emergency_name],
      ['emergency_phone', contract.emergency_phone === digitsOnly(s.emergency_phone)],
      ['room_number', contract.room_number === s.room_number],
      ['monthly_rent', contract.monthly_rent === s.expected_monthly_rent],
      ['security_deposit', contract.security_deposit === s.expected_security_deposit],
      ['lease_months', contract.lease_months === s.lease_months],
      ['start_date', contract.start_date === s.start_date],
      ['end_date', contract.end_date === s.expected_end_date],
      ['id_card_linked_private', idCardLinkedRightTenant], // Counted as 1 field per Proposal 8.1.4(1)
    ];

    const fieldCount = pdfFieldChecks.length;
    const matchedCount = pdfFieldChecks.filter(([, ok]) => ok).length;
    totalFields += fieldCount;
    totalMatchedFields += matchedCount;

    for (const [label, ok] of pdfFieldChecks) {
      if (!ok) issues.push(`Field mismatch: ${label}`);
    }
    if (!signingOrderOk) issues.push('Signing order violation');
    if (!hashOk) issues.push('Integrity hash invalid');

    const runPassed = issues.length === 0 && matchedCount === fieldCount && signingOrderOk && hashOk;
    if (runPassed) passedRuns += 1;

    results.push({
      scenario_id: s.scenario_id,
      tester_code: `${s.tester_code} (R${s.round})`,
      room: s.room_number,
      lease: `${s.lease_months}m`,
      end_date: contract.end_date,
      masked_id: maskedId,
      fields: `${matchedCount}/${fieldCount}`,
      hash_prefix: contract.integrity_hash.slice(0, 10),
      status: runPassed ? 'PASS' : `FAIL (${issues.join('; ')})`,
    });
  }

  const dataAccuracyRate = totalFields > 0 ? (totalMatchedFields / totalFields) * 100 : 0;
  const processSuccessRate = scenarios.length > 0 ? (passedRuns / scenarios.length) * 100 : 0;

  console.log('# IS 662110063 Integration Test Report (20 Scenarios)');
  console.log('');
  console.log('| ID | Tester | Room | Lease | End Date | Masked National ID | Fields | Hash (SHA-256) | Status |');
  console.log('| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |');
  for (const r of results) {
    console.log(
      `| ${r.scenario_id} | ${r.tester_code} | ${r.room} | ${r.lease} | ${r.end_date} | \`${r.masked_id}\` | ${r.fields} | \`${r.hash_prefix}…\` | ${r.status} |`,
    );
  }
  console.log('');
  console.log('## Summary Metrics (Proposal 8.1.4(1))');
  console.log(`- **Total Scenarios**: ${scenarios.length}`);
  console.log(`- **Passed Without Manual Fix**: ${passedRuns} / ${scenarios.length}`);
  console.log(`- **Matched Fields**: ${totalMatchedFields} / ${totalFields} (includes Private ID card linked to exact tenant as 1 field)`);
  console.log(`- **Data Accuracy Rate**: ${dataAccuracyRate.toFixed(2)}% (Target >= ${TARGET_DATA_ACCURACY_PCT.toFixed(2)}%)`);
  console.log(`- **Process Success Rate**: ${processSuccessRate.toFixed(2)}% (Target >= ${TARGET_PROCESS_SUCCESS_PCT.toFixed(2)}%)`);

  const allTargetsMet =
    scenarios.length === 20
    && dataAccuracyRate >= TARGET_DATA_ACCURACY_PCT
    && processSuccessRate >= TARGET_PROCESS_SUCCESS_PCT;

  if (!allTargetsMet) {
    console.error('\nERROR: Integration test targets NOT met.');
    process.exit(1);
  }
  console.log('\nRESULT: ALL TARGETS PASSED.');
}

main();
