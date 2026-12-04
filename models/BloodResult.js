'use strict';

module.exports = (sequelize, DataTypes) => {
  const BloodResult = sequelize.define('BloodResult', {
    id: { type: DataTypes.CHAR(36), primaryKey: true },
    blood_order_id: { type: DataTypes.CHAR(36), allowNull: false },
    blood_sample_id: { type: DataTypes.CHAR(36), allowNull: true },
    test_id: { type: DataTypes.STRING(80), allowNull: false },
    test_name: { type: DataTypes.STRING(255), allowNull: false },
    value: { type: DataTypes.STRING(120), allowNull: false },
    unit: { type: DataTypes.STRING(40), allowNull: true },
    flag: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'normal' },
    reference_range: { type: DataTypes.STRING(80), allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    entered_by: { type: DataTypes.CHAR(36), allowNull: false },
    confirmed_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'blood_results',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  BloodResult.associate = (models) => {
    BloodResult.belongsTo(models.BloodOrder, { foreignKey: 'blood_order_id', as: 'order' });
    BloodResult.belongsTo(models.BloodSample, { foreignKey: 'blood_sample_id', as: 'sample' });
    BloodResult.belongsTo(models.User, { foreignKey: 'entered_by', as: 'enteredBy' });
  };

  return BloodResult;
};
