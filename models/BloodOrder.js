'use strict';

module.exports = (sequelize, DataTypes) => {
  const BloodOrder = sequelize.define('BloodOrder', {
    id: { type: DataTypes.CHAR(36), primaryKey: true },
    visit_id: { type: DataTypes.CHAR(36), allowNull: false },
    consultation_id: { type: DataTypes.CHAR(36), allowNull: true },
    requested_by: { type: DataTypes.CHAR(36), allowNull: false },
    return_department: { type: DataTypes.STRING(50), allowNull: false },
    clinical_notes: { type: DataTypes.TEXT },
    tests: { type: DataTypes.JSON, allowNull: false },
    is_emergency: { type: DataTypes.BOOLEAN, defaultValue: false },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'pending_collection',
    },
    queue_entry_id: { type: DataTypes.CHAR(36), allowNull: true },
    completed_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'blood_orders',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  BloodOrder.associate = (models) => {
    BloodOrder.belongsTo(models.Visit, { foreignKey: 'visit_id', as: 'visit' });
    BloodOrder.belongsTo(models.Consultation, { foreignKey: 'consultation_id', as: 'consultation' });
    BloodOrder.belongsTo(models.User, { foreignKey: 'requested_by', as: 'requestedBy' });
    BloodOrder.belongsTo(models.QueueEntry, { foreignKey: 'queue_entry_id', as: 'queueEntry' });
    BloodOrder.hasMany(models.BloodSample, { foreignKey: 'blood_order_id', as: 'samples' });
    BloodOrder.hasMany(models.BloodResult, { foreignKey: 'blood_order_id', as: 'results' });
  };

  return BloodOrder;
};
