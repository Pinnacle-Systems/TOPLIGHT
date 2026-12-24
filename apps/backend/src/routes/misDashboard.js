import { Router } from 'express';
import {
    getMoreDetails,
    getUserMobData,
} from '../services/misDashboardService.js';

const router = Router();

router?.get('/getMoreDetails', getMoreDetails);
router?.get('/getUserMobData', getUserMobData);

export default router;
