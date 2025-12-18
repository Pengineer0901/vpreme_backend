import User from '../models/User.js';
import Referral from '../models/Referral.js';
import jwt from 'jsonwebtoken';

const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET || 'vpreme_secret_key', {
    expiresIn: process.env.JWT_EXPIRE || '7d'
  });
};

export const register = async (req, res, next) => {
  try {
    const { email, password, name, referralCode } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email already exists'
      });
    }

    let referredByUser = null;
    if (referralCode) {
      referredByUser = await User.findOne({ referralCode });
      if (referredByUser) {
        referredByUser.referralCount += 1;
        await referredByUser.save();
      }
    }

    const user = await User.create({
      email,
      password,
      username: name,
      referredBy: referredByUser?._id
    });

    if (referredByUser) {
      await Referral.findOneAndUpdate(
        { userId: referredByUser._id },
        {
          $push: { referredUsers: user._id },
          $inc: { points: 1 }
        },
        { new: true, upsert: true }
      );
    }

    await Referral.create({
      userId: user._id,
      referralCode: user.referralCode,
      referredUsers: []
    });

    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: {
        user: {
          _id: user._id,
          email: user.email,
          username: user.username,
          isAdmin: user.isAdmin,
          isPremium: user.isPremium,
          referralCode: user.referralCode
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const token = generateToken(user._id);

    res.json({
      success: true,
      message: 'Logged in successfully',
      data: {
        user: {
          _id: user._id,
          email: user.email,
          username: user.username || user.email.split('@')[0],
          isAdmin: user.isAdmin,
          isPremium: user.isPremium,
          referralCode: user.referralCode,
          referralCount: user.referralCount
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: {
        user: {
          _id: user._id,
          email: user.email,
          username: user.username || user.email.split('@')[0],
          isAdmin: user.isAdmin,
          isPremium: user.isPremium,
          referralCode: user.referralCode,
          referralCount: user.referralCount
        }
      }
    });
  } catch (error) {
    next(error);
  }
};
