import { Router } from 'express';
import { TeacherController } from '../controllers/TeacherController';
import { requireMasterPinMiddleware } from '../lib/masterPinService';

const router = Router();
const requireTeachersBankPin = requireMasterPinMiddleware('view-teachers-bank', {
  allowTeacherSelfRead: true,
});

router.get('/', requireTeachersBankPin, TeacherController.getAll);
router.get('/:id', requireTeachersBankPin, TeacherController.getById);
router.post('/', requireTeachersBankPin, TeacherController.save);
router.put('/:id', requireTeachersBankPin, TeacherController.save);
router.delete('/:id', requireTeachersBankPin, TeacherController.delete);
router.get('/:id/schedule', requireTeachersBankPin, TeacherController.getSchedule);

export default router;
