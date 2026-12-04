'use strict';

module.exports = (sequelize, DataTypes) => {
  const BloodSample = sequelize.define('BloodSample', {
    id: { type: DataTypes.CHAR(36), primaryKey: true },
    blood_order_id: { type: DataTypes.CHAR(36), allowNull: false },
    barcode: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    collected_by: { type: DataTypes.CHAR(36), allowNull: true },
    collected_at: { type: DataTypes.DATE, allowNull: true },
    status: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'collected',
    },
    rejection_reason: { type: DataTypes.TEXT, allowNull: true },
    rejected_by: { type: DataTypes.CHAR(36), allowNull: true },
    rejected_at: { type: DataTypes.DATE, allowNull: true },
    retained_until: { type: DataTypes.DATE, allowNull: true },
    disposed_by: { type: DataTypes.CHAR(36), allowNull: true },
    disposed_at: { type: DataTypes.DATE, allowNull: true },
    disposal_notes: { type: DataTypes.TEXT, allowNull: true },
  }, {
    tableName: 'blood_samples',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  BloodSample.associate = (models) => {
    BloodSample.belongsTo(models.BloodOrder, { foreignKey: 'blood_order_id', as: 'order' });
    BloodSample.belongsTo(models.User, { foreignKey: 'collected_by', as: 'collectedBy' });
    BloodSample.belongsTo(models.User, { foreignKey: 'rejected_by', as: 'rejectedBy' });
    BloodSample.belongsTo(models.User, { foreignKey: 'disposed_by', as: 'disposedBy' });
    BloodSample.hasMany(models.BloodResult, { foreignKey: 'blood_sample_id', as: 'results' });
  };

  return BloodSample;
};
