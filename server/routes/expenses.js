import express from 'express';
import PostalCharge from '../models/PostalCharge.js';
import TravelCharge from '../models/TravelCharge.js';
import Region from '../models/Region.js';
import Option from '../models/Option.js';
import { requireRole } from '../middleware/auth.js';

const router = express.Router();

// Helper to safely check if string is a valid MongoDB ObjectId
const isValidObjectId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

// GET /api/expenses/postal-rates (Prefecture NxN matrix)
router.get('/postal-rates', async (req, res) => {
  try {
    const option = await Option.findOne({ type: 'POSTAL_RATE_MATRIX' });
    if (option && option.value) {
      try {
        return res.json(JSON.parse(option.value));
      } catch (e) {
        return res.json({});
      }
    }
    res.json({});
  } catch (error) {
    console.error('Error fetching postal rates matrix:', error);
    res.status(500).json({ message: '郵送料金表を取得できませんでした' });
  }
});

// PUT /api/expenses/postal-rates
router.put('/postal-rates', requireRole('admin', 'account'), async (req, res) => {
  try {
    const rates = req.body;
    if (!rates || typeof rates !== 'object') {
      return res.status(400).json({ message: '料金表のデータ形式が正しくありません' });
    }

    await Option.findOneAndUpdate(
      { type: 'POSTAL_RATE_MATRIX' },
      { type: 'POSTAL_RATE_MATRIX', label: 'Postage Rate Matrix', value: JSON.stringify(rates) },
      { upsert: true, new: true }
    );

    res.json({ message: '郵送料金表を保存しました' });
  } catch (error) {
    console.error('Error saving postal rates matrix:', error);
    res.status(500).json({ message: '郵送料金表を保存できませんでした' });
  }
});

// 分割を選べる金額（シートの「?万円以上なら分割希望を聞く」。2026-12-13 決定：初期値 5万円、経費設定で変更）
// 合計がこの金額を超えたときだけ、登録画面で「一括／分割」を選べる
export const DEFAULT_INSTALLMENT_THRESHOLD = 50000;

router.get('/installment-threshold', async (req, res) => {
  try {
    const option = await Option.findOne({ type: 'INSTALLMENT_THRESHOLD' }).lean();
    const amount = Number(option?.value);
    res.json({ amount: Number.isFinite(amount) && amount >= 0 ? amount : DEFAULT_INSTALLMENT_THRESHOLD });
  } catch (error) {
    console.error('Error fetching installment threshold:', error);
    res.status(500).json({ message: '分割を選べる金額を取得できませんでした' });
  }
});

router.put('/installment-threshold', requireRole('admin', 'account'), async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isInteger(amount) || amount < 0 || amount > 100000000) {
      return res.status(400).json({ message: '金額は0以上の整数で入力してください' });
    }
    await Option.findOneAndUpdate(
      { type: 'INSTALLMENT_THRESHOLD' },
      { type: 'INSTALLMENT_THRESHOLD', label: '分割を選べる金額', value: String(amount) },
      { upsert: true, new: true }
    );
    res.json({ amount, message: '分割を選べる金額を保存しました' });
  } catch (error) {
    console.error('Error saving installment threshold:', error);
    res.status(500).json({ message: '分割を選べる金額を保存できませんでした' });
  }
});

// GET /api/expenses/japanese-regions (Hierarchical regions & prefectures)
router.get('/japanese-regions', async (req, res) => {
  try {
    const option = await Option.findOne({ type: 'JAPANESE_REGIONS_CONFIG' });
    if (option && option.value) {
      try {
        const parsed = JSON.parse(option.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return res.json(parsed);
        }
      } catch (e) {
        return res.json([]);
      }
    }
    res.json([]);
  } catch (error) {
    console.error('Error fetching Japanese regions config:', error);
    res.status(500).json({ message: '地域設定を取得できませんでした' });
  }
});

// PUT /api/expenses/japanese-regions
router.put('/japanese-regions', requireRole('admin', 'account'), async (req, res) => {
  try {
    const regions = req.body;
    if (!Array.isArray(regions)) {
      return res.status(400).json({ message: '地域設定のデータ形式が正しくありません' });
    }

    await Option.findOneAndUpdate(
      { type: 'JAPANESE_REGIONS_CONFIG' },
      { type: 'JAPANESE_REGIONS_CONFIG', label: 'Japanese Regions Configuration', value: JSON.stringify(regions) },
      { upsert: true, new: true }
    );

    res.json({ message: '地域設定を保存しました' });
  } catch (error) {
    console.error('Error saving Japanese regions config:', error);
    res.status(500).json({ message: '地域設定を保存できませんでした' });
  }
});

// GET /api/expenses/travel-rates (Prefecture NxN travel matrix)
router.get('/travel-rates', async (req, res) => {
  try {
    const option = await Option.findOne({ type: 'TRAVEL_RATE_MATRIX' });
    if (option && option.value) {
      try {
        return res.json(JSON.parse(option.value));
      } catch (e) {
        return res.json({});
      }
    }
    res.json({});
  } catch (error) {
    console.error('Error fetching travel rates matrix:', error);
    res.status(500).json({ message: '交通費料金表を取得できませんでした' });
  }
});

// PUT /api/expenses/travel-rates
router.put('/travel-rates', requireRole('admin', 'account'), async (req, res) => {
  try {
    const rates = req.body;
    if (!rates || typeof rates !== 'object') {
      return res.status(400).json({ message: '料金表のデータ形式が正しくありません' });
    }

    await Option.findOneAndUpdate(
      { type: 'TRAVEL_RATE_MATRIX' },
      { type: 'TRAVEL_RATE_MATRIX', label: 'Travel Rate Matrix', value: JSON.stringify(rates) },
      { upsert: true, new: true }
    );

    res.json({ message: '交通費料金表を保存しました' });
  } catch (error) {
    console.error('Error saving travel rates matrix:', error);
    res.status(500).json({ message: '交通費料金表を保存できませんでした' });
  }
});

// GET /api/expenses/postal
router.get('/postal', async (req, res) => {
  try {
    const charges = await PostalCharge.find({}).populate('departure');
    const matrix = {};
    charges.forEach(doc => {
      if (doc.departure && doc.charges) {
        matrix[doc.departure._id] = Object.fromEntries(doc.charges);
      }
    });
    res.json(matrix);
  } catch (error) {
    console.error('Error fetching postal charges:', error);
    res.status(500).json({ message: '郵送料を取得できませんでした' });
  }
});

// PUT /api/expenses/postal
router.put('/postal', requireRole('admin', 'account'), async (req, res) => {
  try {
    const matrix = req.body;
    if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) {
      return res.status(400).json({ message: '料金表のデータ形式が正しくありません' });
    }

    for (const [departureId, charges] of Object.entries(matrix)) {
      // Prevent prototype pollution & validate valid MongoDB ID
      if (departureId === '__proto__' || departureId === 'constructor' || departureId === 'prototype') continue;
      if (!isValidObjectId(departureId)) continue;
      if (!charges || typeof charges !== 'object') continue;

      await PostalCharge.findOneAndUpdate(
        { departure: departureId },
        { departure: departureId, charges },
        { upsert: true, new: true }
      );
    }
    res.json({ message: '郵送料を保存しました' });
  } catch (error) {
    console.error('Error saving postal charges:', error);
    res.status(500).json({ message: '郵送料を保存できませんでした' });
  }
});

// GET /api/expenses/travel
router.get('/travel', async (req, res) => {
  try {
    const charges = await TravelCharge.find({}).populate('departure');
    const matrix = {};
    charges.forEach(doc => {
      if (doc.departure && doc.charges) {
        matrix[doc.departure._id] = Object.fromEntries(doc.charges);
      }
    });
    res.json(matrix);
  } catch (error) {
    console.error('Error fetching travel charges:', error);
    res.status(500).json({ message: '交通費を取得できませんでした' });
  }
});

// PUT /api/expenses/travel
router.put('/travel', requireRole('admin', 'account'), async (req, res) => {
  try {
    const matrix = req.body;
    if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) {
      return res.status(400).json({ message: '料金表のデータ形式が正しくありません' });
    }

    for (const [departureId, charges] of Object.entries(matrix)) {
      if (departureId === '__proto__' || departureId === 'constructor' || departureId === 'prototype') continue;
      if (!isValidObjectId(departureId)) continue;
      if (!charges || typeof charges !== 'object') continue;

      await TravelCharge.findOneAndUpdate(
        { departure: departureId },
        { departure: departureId, charges },
        { upsert: true, new: true }
      );
    }
    res.json({ message: '交通費を保存しました' });
  } catch (error) {
    console.error('Error saving travel charges:', error);
    res.status(500).json({ message: '交通費を保存できませんでした' });
  }
});

export default router;
