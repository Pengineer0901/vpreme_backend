import express from 'express';
import { protect } from '../middleware/auth.js';
import Referral from '../models/Referral.js';
import User from '../models/User.js';

const router = express.Router();

router.get('/me', protect, async (req, res) => {
  try {
    if (!req.userId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    
    // ✅ Get BOTH User & Referral data
    const [user, referral] = await Promise.all([
      User.findById(req.userId),
      Referral.findOne({ userId: req.userId })
    ]);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({
      success: true,
      data: {
        user: {
          _id: user._id,
          referralCode: user.referralCode,
          referralCount: user.referralCount || 0,
          referredBy: user.referredBy || null,
          isPremium: user.isPremium || false,
          rewardsClaimed: user.rewardsClaimed || []  // ✅ Add this field to User schema
        },
        referral: {
          points: referral?.points || 0,
          referredUsers: referral?.referredUsers?.length || 0
        }
      }
    });
  } catch (error) {
    console.error('Get referral error:', error);
    res.status(500).json({ success: false, message: 'Failed to get referral data' });
  }
});


router.post('/apply', protect, async (req, res) => {
  try {
    const { code } = req.body;

    if (!code) {
      return res.status(400).json({ success: false, message: 'Referral code is required' });
    }

    const referralUser = await User.findOne({ referralCode: code.toUpperCase() });
    if (!referralUser) {
      return res.status(404).json({ success: false, message: 'Invalid referral code' });
    }

    const userReferral = await Referral.findOne({ userId: req.userId });
    if (!userReferral) {
      return res.status(400).json({ success: false, message: 'No referral record found' });
    }

    // ✅ Check if already applied
    if (userReferral.referredBy) {
      return res.status(400).json({ success: false, message: 'Referral already applied' });
    }

    // ✅ Update user's referral record
    userReferral.referredBy = referralUser._id;
    await userReferral.save();

    // ✅ Add to referrer's referredUsers & increment points
    await Referral.findOneAndUpdate(
      { userId: referralUser._id },
      { 
        $push: { referredUsers: req.userId },
        $inc: { points: 10 }
      },
      { upsert: true }
    );

    res.json({ success: true, message: 'Referral code applied successfully' });
  } catch (error) {
    console.error('Apply referral error:', error);
    res.status(500).json({ success: false, message: 'Failed to apply referral code' });
  }
});

router.post('/claim-reward', protect, async (req, res) => {
  try {
    const { tier, rewardType } = req.body;
    const user = await User.findById(req.userId);
    const referral = await Referral.findOne({ userId: req.userId });

    if (!referral || referral.points < tier) {
      return res.status(400).json({ success: false, message: `Need ${tier} points` });
    }

    if (user.rewardsClaimed?.includes(tier.toString())) {
      return res.status(400).json({ success: false, message: 'Reward already claimed' });
    }

    // ✅ Apply reward based on type
    switch (rewardType) {
      case 'extended_trial':
        user.premiumExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        break;
      case 'premium_discount':
        user.premiumDiscount = 50; // 50% off
        break;
      case 'premium_upgrade':
        user.isPremium = true;
        user.premiumExpiry = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000);
        break;
    }

    // ✅ Track claimed reward
    user.rewardsClaimed = user.rewardsClaimed || [];
    user.rewardsClaimed.push(tier.toString());
    
    // ✅ Deduct points
    referral.points -= tier;
    
    await Promise.all([user.save(), referral.save()]);

    res.json({ success: true, message: 'Reward claimed successfully!' });
  } catch (error) {
    console.error('Claim reward error:', error);
    res.status(500).json({ success: false, message: 'Failed to claim reward' });
  }
});


export default router;
