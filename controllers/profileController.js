
import mongoose from 'mongoose';
import User from '../models/User.js';
import Menu from '../models/Menu.js';

const getUserId = req => req.user._id;

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req)).select(
      'name mobile email addresses preferences createdAt',
    );

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({success: true, user});
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const updateProfile = async (req, res) => {
  try {
    const {name, email} = req.body;

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({message: 'Name is required'});
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({message: 'Invalid email address'});
    }

    const user = await User.findByIdAndUpdate(
      getUserId(req),
      {
        $set: {
          name: name.trim(),
          email: email ? email.trim().toLowerCase() : '',
        },
      },
      {new: true, runValidators: true},
    ).select('name mobile email addresses preferences');

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({
      success: true,
      message: 'Profile updated successfully',
      user,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const getAddresses = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req)).select('addresses');

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({success: true, addresses: user.addresses});
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const addAddress = async (req, res) => {
  try {
    const {
      label,
      fullName,
      mobile,
      addressLine,
      landmark,
      city,
      state,
      pincode,
      latitude,
      longitude,
      isDefault,
    } = req.body;

    if (!addressLine?.trim()) {
      return res.status(400).json({message: 'Address is required'});
    }

    if (mobile && !/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({message: 'Invalid mobile number'});
    }

    const user = await User.findById(getUserId(req));

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    const makeDefault = Boolean(isDefault) || user.addresses.length === 0;

    if (makeDefault) {
      user.addresses.forEach(address => {
        address.isDefault = false;
      });
    }

    user.addresses.push({
      label: label || 'Home',
      fullName: fullName || user.name,
      mobile: mobile || user.mobile,
      addressLine: addressLine.trim(),
      landmark: landmark || '',
      city: city || 'Delhi',
      state: state || 'Delhi',
      pincode: pincode || '',
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      isDefault: makeDefault,
    });

    await user.save();

    return res.status(201).json({
      success: true,
      message: 'Address added successfully',
      addresses: user.addresses,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const updateAddress = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    const address = user.addresses.id(req.params.id);

    if (!address) {
      return res.status(404).json({message: 'Address not found'});
    }

    const allowedFields = [
      'label',
      'fullName',
      'mobile',
      'addressLine',
      'landmark',
      'city',
      'state',
      'pincode',
      'latitude',
      'longitude',
    ];

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        address[field] = req.body[field];
      }
    });

    if (req.body.isDefault === true) {
      user.addresses.forEach(item => {
        item.isDefault = false;
      });
      address.isDefault = true;
    }

    if (!address.addressLine?.trim()) {
      return res.status(400).json({message: 'Address is required'});
    }

    if (address.mobile && !/^[6-9]\d{9}$/.test(address.mobile)) {
      return res.status(400).json({message: 'Invalid mobile number'});
    }

    await user.save();

    return res.json({
      success: true,
      message: 'Address updated successfully',
      addresses: user.addresses,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const deleteAddress = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    const address = user.addresses.id(req.params.id);

    if (!address) {
      return res.status(404).json({message: 'Address not found'});
    }

    const wasDefault = address.isDefault;

    address.deleteOne();

    if (wasDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }

    await user.save();

    return res.json({
      success: true,
      message: 'Address deleted successfully',
      addresses: user.addresses,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const setDefaultAddress = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req));

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    const address = user.addresses.id(req.params.id);

    if (!address) {
      return res.status(404).json({message: 'Address not found'});
    }

    user.addresses.forEach(item => {
      item.isDefault = String(item._id) === String(address._id);
    });

    await user.save();

    return res.json({
      success: true,
      message: 'Default address updated',
      addresses: user.addresses,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const getFavourites = async (req, res) => {
  try {
    const user = await User.findById(getUserId(req))
      .populate({
        path: 'favourites',
        match: {isAvailable: true},
        populate: {path: 'category', select: 'name slug'},
      })
      .select('favourites');

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({
      success: true,
      favourites: user.favourites || [],
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const addFavourite = async (req, res) => {
  try {
    const {menuId} = req.params;

    if (!mongoose.isValidObjectId(menuId)) {
      return res.status(400).json({message: 'Invalid menu item'});
    }

    const menu = await Menu.findOne({
      _id: menuId,
      isAvailable: true,
    });

    if (!menu) {
      return res.status(404).json({message: 'Menu item not available'});
    }

    const user = await User.findByIdAndUpdate(
      getUserId(req),
      {$addToSet: {favourites: menu._id}},
      {new: true},
    ).select('favourites');

    return res.json({
      success: true,
      message: 'Added to favourites',
      favourites: user.favourites,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const removeFavourite = async (req, res) => {
  try {
    const {menuId} = req.params;

    if (!mongoose.isValidObjectId(menuId)) {
      return res.status(400).json({message: 'Invalid menu item'});
    }

    const user = await User.findByIdAndUpdate(
      getUserId(req),
      {$pull: {favourites: menuId}},
      {new: true},
    ).select('favourites');

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({
      success: true,
      message: 'Removed from favourites',
      favourites: user.favourites,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};

export const updatePreferences = async (req, res) => {
  try {
    const allowed = [
      'orderUpdates',
      'promotionalNotifications',
      'tiffinReminders',
    ];

    const updates = {};

    allowed.forEach(key => {
      if (typeof req.body[key] === 'boolean') {
        updates[`preferences.${key}`] = req.body[key];
      }
    });

    if (!Object.keys(updates).length) {
      return res.status(400).json({message: 'No valid preferences provided'});
    }

    const user = await User.findByIdAndUpdate(
      getUserId(req),
      {$set: updates},
      {new: true, runValidators: true},
    ).select('preferences');

    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    return res.json({
      success: true,
      message: 'Preferences updated',
      preferences: user.preferences,
    });
  } catch (error) {
    return res.status(500).json({message: error.message});
  }
};
