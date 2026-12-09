import { Router } from 'express';
import {
  delete_Common_Data,
  get,
  getBuyer,
  getCompCodeData,
  getMonthData,
  Update_Common_Data_prisma,
  getFinancialYears,
  getBuyers,
  getMonths,
  getCompanyCodesData,
  deleteCommonData,
  updateCommonData,
} from '../services/commonMastersService.js';

const router = Router();

// ── Financial Years & Masters ───────────────────────────────────────────────
router.get('/', get);
router.get('/financial-years', getFinancialYears);

// ── Buyers & Companies ─────────────────────────────────────────────────────
router.get('/getBuyer', getBuyer);
router.get('/buyers', getBuyers);
router.get('/getMonth', getMonthData);
router.get('/months', getMonths);
router.get('/getCompCodeData', getCompCodeData);
router.get('/company-codes', getCompanyCodesData);

// ── Generic Prisma Master Data Operations ──────────────────────────────────
router.post('/update', Update_Common_Data_prisma);
router.put('/update', updateCommonData);
router.post('/delete', delete_Common_Data);
router.delete('/delete', deleteCommonData);

export default router;
