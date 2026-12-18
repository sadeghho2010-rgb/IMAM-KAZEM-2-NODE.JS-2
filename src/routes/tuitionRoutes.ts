import { Router } from 'express';
import { TuitionController } from '../controllers/TuitionController';
import { requireMasterPinMiddleware } from '../lib/masterPinService';

const router = Router();
const requireFinancePin = requireMasterPinMiddleware('enter-finance', {
  allowStudentSelfRead: true,
});

// Sub-routes before /:id
router.get('/report', requireFinancePin, TuitionController.getReport);
router.get('/student/:studentId', requireFinancePin, TuitionController.getByStudent);
router.post('/calculate', requireFinancePin, TuitionController.calculate);

router.get('/', requireFinancePin, TuitionController.getAll);
router.post('/', requireFinancePin, TuitionController.save);
router.put('/:id', requireFinancePin, TuitionController.save);
router.delete('/:id', requireFinancePin, TuitionController.delete);
router.post('/:id/pay', requireFinancePin, TuitionController.markPaid);

export default router;
