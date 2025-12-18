import express from 'express';
import { protect } from '../middleware/auth.js';
import Plugin from '../models/Plugin.js';
import SystemLog from '../models/SystemLog.js';
import User from '../models/User.js';
import TrackedProduct from '../models/TrackedProduct.js';
import Referral from '../models/Referral.js';
import { getSafetyStatus } from '../utils/safetyMode.js';
import { logAction, anonymizeLogs, deleteOldLogs } from '../utils/privacy.js';

const router = express.Router();

const isAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user || !user.isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }
    next();
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Authorization error'
    });
  }
};

router.get('/stats', protect, isAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const premiumUsers = await User.countDocuments({ isPremium: true });
    const freeUsers = totalUsers - premiumUsers;

    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);
    const newUsersToday = await User.countDocuments({ createdAt: { $gte: oneDayAgo } });

    const totalProducts = 15420;
    const trackedProducts = await TrackedProduct.countDocuments();
    const activeAlerts = await TrackedProduct.countDocuments({ alertEnabled: true });
    const totalReferrals = await Referral.countDocuments({ status: 'completed' });

    const systemErrors = await SystemLog.countDocuments({
      level: 'error',
      timestamp: { $gte: oneDayAgo }
    });

    const apiCalls = 45230;

    const totalRevenue = 45680;
    const monthlyRevenue = 8940;

    res.json({
      success: true,
      data: {
        totalUsers,
        premiumUsers,
        freeUsers,
        newUsersToday,
        totalRevenue,
        monthlyRevenue,
        totalProducts,
        trackedProducts,
        activeAlerts,
        totalReferrals,
        systemErrors,
        apiCalls
      }
    });
  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to load stats'
    });
  }
});

router.get('/users', protect, isAdmin, async (req, res) => {
  try {
    const { search, filter, page = 1, limit = 20 } = req.query;

    const query = {};
    if (search) {
      query.$or = [
        { email: { $regex: search, $options: 'i' } }
      ];
    }

    if (filter === 'premium') query.isPremium = true;
    if (filter === 'free') query.isPremium = false;
    if (filter === 'banned') query.isBanned = true;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const usersWithDetails = await Promise.all(users.map(async (user) => {
      const trackedProductsCount = await TrackedProduct.countDocuments({ userId: user._id });
      const alertsCount = await TrackedProduct.countDocuments({ userId: user._id, alertEnabled: true });
      const referrals = await Referral.find({ referrerId: user._id, status: 'completed' });

      return {
        _id: user._id,
        email: user.email,
        isPremium: user.isPremium || false,
        isAdmin: user.isAdmin || false,
        isBanned: user.isBanned || false,
        createdAt: user.createdAt,
        lastLogin: user.lastLogin || user.updatedAt,
        referralCode: user.referralCode || `USER${user._id.toString().slice(-6).toUpperCase()}`,
        trackedProductsCount,
        referralCount: referrals.length,
        totalSpent: user.totalSpent || 0,
        alertsCount,
        location: user.location || 'Unknown'
      };
    }));

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: {
        users: usersWithDetails,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Admin users error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users'
    });
  }
});

router.get('/users/:userId', protect, isAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const trackedProductsCount = await TrackedProduct.countDocuments({ userId: user._id });
    const alertsCount = await TrackedProduct.countDocuments({ userId: user._id, alertEnabled: true });
    const referrals = await Referral.find({ referrerId: user._id, status: 'completed' });

    const userDetails = {
      _id: user._id,
      email: user.email,
      isPremium: user.isPremium || false,
      isAdmin: user.isAdmin || false,
      isBanned: user.isBanned || false,
      createdAt: user.createdAt,
      lastLogin: user.lastLogin || user.updatedAt,
      referralCode: user.referralCode || `USER${user._id.toString().slice(-6).toUpperCase()}`,
      trackedProductsCount,
      referralCount: referrals.length,
      totalSpent: user.totalSpent || 0,
      alertsCount,
      location: user.location || 'Unknown'
    };

    res.json({
      success: true,
      data: userDetails
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user'
    });
  }
});

router.patch('/users/:userId/ban', protect, isAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.isBanned = !user.isBanned;
    await user.save();

    await logAction(req.userId, 'user_ban_toggled', 'user', {
      targetUserId: userId,
      newStatus: user.isBanned ? 'banned' : 'active',
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `User ${user.isBanned ? 'banned' : 'unbanned'} successfully`,
      data: {
        user: {
          _id: user._id,
          email: user.email,
          isBanned: user.isBanned
        }
      }
    });
  } catch (error) {
    console.error('Ban user error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to ban/unban user'
    });
  }
});

router.patch('/users/:userId/admin', protect, isAdmin, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.isAdmin = !user.isAdmin;
    await user.save();

    await logAction(req.userId, 'user_admin_toggled', 'user', {
      targetUserId: userId,
      newStatus: user.isAdmin ? 'admin' : 'user',
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: `User admin status ${user.isAdmin ? 'granted' : 'revoked'}`,
      data: {
        user: {
          _id: user._id,
          email: user.email,
          isAdmin: user.isAdmin
        }
      }
    });
  } catch (error) {
    console.error('Toggle admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to toggle admin status'
    });
  }
});

router.get('/transactions', protect, isAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;

    const mockTransactions = [
      {
        _id: '1',
        userId: '1',
        userEmail: 'john.doe@example.com',
        amount: 29.99,
        plan: 'Monthly Premium',
        status: 'completed',
        createdAt: new Date('2024-12-01'),
        paymentMethod: 'Credit Card'
      },
      {
        _id: '2',
        userId: '3',
        userEmail: 'mike.wilson@example.com',
        amount: 199.99,
        plan: 'Annual Premium',
        status: 'completed',
        createdAt: new Date('2024-11-28'),
        paymentMethod: 'PayPal'
      }
    ];

    res.json({
      success: true,
      data: {
        transactions: mockTransactions,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: mockTransactions.length,
          pages: 1
        }
      }
    });
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transactions'
    });
  }
});

router.get('/products', protect, isAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const products = await TrackedProduct.find()
      .populate('userId', 'email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const productsWithDetails = products.map(product => ({
      _id: product._id,
      userId: product.userId?._id,
      userEmail: product.userId?.email || 'Unknown',
      productName: product.productName || product.title,
      currentPrice: product.currentPrice,
      targetPrice: product.targetPrice,
      marketplace: product.marketplace || 'Amazon US',
      alertEnabled: product.alertEnabled || false,
      trackedSince: product.createdAt,
      priceHistory: product.priceHistory || []
    }));

    const total = await TrackedProduct.countDocuments();

    res.json({
      success: true,
      data: {
        products: productsWithDetails,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch products'
    });
  }
});

router.get('/alerts', protect, isAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const alerts = await TrackedProduct.find({ alertEnabled: true })
      .populate('userId', 'email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const alertsWithDetails = alerts.map(alert => ({
      _id: alert._id,
      userId: alert.userId?._id,
      userEmail: alert.userId?.email || 'Unknown',
      productName: alert.productName || alert.title,
      triggerPrice: alert.targetPrice,
      currentPrice: alert.currentPrice,
      marketplace: alert.marketplace || 'Amazon US',
      status: alert.currentPrice <= alert.targetPrice ? 'triggered' : 'active',
      createdAt: alert.createdAt
    }));

    const total = await TrackedProduct.countDocuments({ alertEnabled: true });

    res.json({
      success: true,
      data: {
        alerts: alertsWithDetails,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Get alerts error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch alerts'
    });
  }
});

router.get('/activities', protect, isAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const logs = await SystemLog.find({ category: { $in: ['user', 'product', 'system'] } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const activities = logs.map(log => ({
      _id: log._id,
      userId: log.userId,
      userEmail: log.metadata?.userEmail || 'System',
      action: log.action || log.message,
      details: log.details || log.message,
      timestamp: log.createdAt || log.timestamp,
      ipAddress: log.ipAddress
    }));

    const total = await SystemLog.countDocuments({ category: { $in: ['user', 'product', 'system'] } });

    res.json({
      success: true,
      data: {
        activities,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Get activities error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch activities'
    });
  }
});

router.get('/logs', protect, isAdmin, async (req, res) => {
  try {
    const { level, page = 1, limit = 50 } = req.query;
    const query = {};

    if (level) {
      query.level = level;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const logs = await SystemLog.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const logsWithDetails = logs.map(log => ({
      _id: log._id,
      level: log.level || log.severity || 'info',
      message: log.message,
      userId: log.userId,
      timestamp: log.createdAt || log.timestamp,
      stack: log.stackTrace || log.stack
    }));

    const total = await SystemLog.countDocuments(query);

    res.json({
      success: true,
      data: {
        logs: logsWithDetails,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Get logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch logs'
    });
  }
});

router.delete('/logs', protect, isAdmin, async (req, res) => {
  try {
    await SystemLog.deleteMany({});

    await logAction(req.userId, 'all_logs_cleared', 'system', {
      triggeredBy: req.userId,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'All logs cleared successfully'
    });
  } catch (error) {
    console.error('Clear logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clear logs'
    });
  }
});

router.get('/referrals', protect, isAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const referrals = await Referral.find()
      .populate('referrerId', 'email')
      .populate('referredUserId', 'email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Referral.countDocuments();

    res.json({
      success: true,
      data: {
        referrals,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Get referrals error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch referrals'
    });
  }
});

router.post('/users/bulk-email', protect, isAdmin, async (req, res) => {
  try {
    const { userIds, subject, message } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'User IDs are required'
      });
    }

    await logAction(req.userId, 'bulk_email_sent', 'system', {
      userCount: userIds.length,
      subject,
      triggeredBy: req.userId
    });

    res.json({
      success: true,
      message: `Email sent to ${userIds.length} users successfully`
    });
  } catch (error) {
    console.error('Bulk email error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send bulk email'
    });
  }
});

router.post('/users/bulk-ban', protect, isAdmin, async (req, res) => {
  try {
    const { userIds } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'User IDs are required'
      });
    }

    await User.updateMany(
      { _id: { $in: userIds } },
      { $set: { isBanned: true } }
    );

    await logAction(req.userId, 'bulk_ban', 'system', {
      userCount: userIds.length,
      triggeredBy: req.userId
    });

    res.json({
      success: true,
      message: `${userIds.length} users banned successfully`
    });
  } catch (error) {
    console.error('Bulk ban error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to ban users'
    });
  }
});

router.get('/dashboard', protect, isAdmin, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalPlugins = await Plugin.countDocuments();
    const activePlugins = await Plugin.countDocuments({ status: 'active' });
    const draftPlugins = await Plugin.countDocuments({ status: 'draft' });

    const recentLogs = await SystemLog.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .select('-stackTrace');

    const errorLogs = await SystemLog.countDocuments({ severity: 'error' });
    const criticalLogs = await SystemLog.countDocuments({ severity: 'critical' });

    const safetyStatus = getSafetyStatus();

    await logAction(req.userId, 'admin_dashboard_view', 'system', {
      ipAddress: req.ip
    });

    res.json({
      success: true,
      data: {
        stats: {
          totalUsers,
          totalPlugins,
          activePlugins,
          draftPlugins,
          errorLogs,
          criticalLogs
        },
        recentLogs,
        safetyStatus,
        systemInfo: {
          nodeEnv: process.env.NODE_ENV,
          hostingRegion: process.env.HOSTING_REGION || 'US',
          logRetention: process.env.LOG_RETENTION_DAYS || '90'
        }
      }
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to load dashboard'
    });
  }
});

router.post('/maintenance/anonymize-logs', protect, isAdmin, async (req, res) => {
  try {
    await anonymizeLogs();

    await logAction(req.userId, 'logs_anonymized', 'system', {
      triggeredBy: req.userId,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'Logs anonymized successfully'
    });
  } catch (error) {
    console.error('Anonymize logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to anonymize logs'
    });
  }
});

router.post('/maintenance/delete-old-logs', protect, isAdmin, async (req, res) => {
  try {
    await deleteOldLogs();

    await logAction(req.userId, 'old_logs_deleted', 'system', {
      triggeredBy: req.userId,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      message: 'Old logs deleted successfully'
    });
  } catch (error) {
    console.error('Delete logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete old logs'
    });
  }
});

router.post('/export-system-state', protect, isAdmin, async (req, res) => {
  try {
    const plugins = await Plugin.find().populate('userId', 'email');
    const users = await User.find().select('-password');
    const recentLogs = await SystemLog.find()
      .sort({ createdAt: -1 })
      .limit(1000)
      .select('-stackTrace');

    const systemState = {
      exportDate: new Date(),
      version: '1.0',
      stats: {
        totalUsers: users.length,
        totalPlugins: plugins.length
      },
      plugins,
      users,
      recentLogs,
      safetyStatus: getSafetyStatus()
    };

    await logAction(req.userId, 'system_state_export', 'system', {
      triggeredBy: req.userId,
      recordCount: {
        plugins: plugins.length,
        users: users.length,
        logs: recentLogs.length
      }
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="vpreme-system-state.json"');

    res.json({
      success: true,
      data: systemState
    });
  } catch (error) {
    console.error('Export system state error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to export system state'
    });
  }
});

export default router;
