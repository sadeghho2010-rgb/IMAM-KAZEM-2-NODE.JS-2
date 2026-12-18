import { Router } from 'express';
import { LoanController } from '../controllers/LoanController';
import { requireMasterPinMiddleware } from '../lib/masterPinService';

const router = Router();
const requireFinancePin = requireMasterPinMiddleware('enter-finance', {
  allowStudentSelfRead: true,
});

// Sub-routes before /:id
router.get('/overdue', requireFinancePin, LoanController.getOverdue);
router.get('/report', requireFinancePin, LoanController.getReport);
router.get('/student/:studentId', requireFinancePin, LoanController.getByStudent);

router.get('/', requireFinancePin, LoanController.getAll);
router.post('/', requireFinancePin, LoanController.create);
router.post('/:id/payment', requireFinancePin, LoanController.recordPayment);

export default router;
