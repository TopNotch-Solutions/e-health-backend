'use strict';

module.exports = (sequelize, DataTypes) => {
  const MaternityNewborn = sequelize.define('MaternityNewborn', {
    id: { type: DataTypes.CHAR(36), primaryKey: true },
    mother_patient_id: { type: DataTypes.CHAR(36), allowNull: false },
    child_patient_id: { type: DataTypes.CHAR(36), allowNull: false },
    mother_visit_id: { type: DataTypes.CHAR(36), allowNull: false },
    episode_id: { type: DataTypes.CHAR(36), allowNull: true },
    registered_from: {
      type: DataTypes.ENUM('maternity_anw', 'maternity_pnw', 'maternity_icu', 'maternity_nicu'),
      allowNull: false,
    },
    date_time_of_birth: { type: DataTypes.DATE, allowNull: false },
    sex: { type: DataTypes.ENUM('male', 'female', 'other'), allowNull: false },
    given_name: { type: DataTypes.STRING(150), allowNull: true },
    birth_weight_grams: { type: DataTypes.INTEGER, allowNull: true },
    gestation_weeks: { type: DataTypes.INTEGER, allowNull: true },
    delivery_type: { type: DataTypes.STRING(100), allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    recorded_by: { type: DataTypes.CHAR(36), allowNull: false },
  }, {
    tableName: 'maternity_newborns',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  });

  MaternityNewborn.associate = (models) => {
    MaternityNewborn.belongsTo(models.Patient, { foreignKey: 'mother_patient_id', as: 'mother' });
    MaternityNewborn.belongsTo(models.Patient, { foreignKey: 'child_patient_id', as: 'child' });
    MaternityNewborn.belongsTo(models.Visit, { foreignKey: 'mother_visit_id', as: 'motherVisit' });
    MaternityNewborn.belongsTo(models.MaternityEpisode, { foreignKey: 'episode_id', as: 'episode' });
    MaternityNewborn.belongsTo(models.User, { foreignKey: 'recorded_by', as: 'recordedBy' });
  };

  return MaternityNewborn;
};
