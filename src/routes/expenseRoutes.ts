import { Router } from 'express';
import { ExpenseController } from '../controllers/ExpenseController';
import { requireMasterPinMiddleware } from '../lib/masterPinService';

const router = Router();
const requireFinancePin = requireMasterPinMiddleware('enter-finance');

// Sub-routes before /:id
router.get('/report', requireFinancePin, ExpenseController.getReport);

router.get('/', requireFinancePin, ExpenseController.getAll);
router.post('/', requireFinancePin, ExpenseController.create);
router.delete('/:id', requireFinancePin, ExpenseController.delete);

export default router;
