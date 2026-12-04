'use strict';

const { addColumnIfMissing, removeColumnIfExists, tableExists } = require('./utils/columnHelpers');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const ts = {
      type: Sequelize.DATE,
      allowNull: false,
      defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
    };

    await addColumnIfMissing(queryInterface, 'patients', 'mother_patient_id', {
      type: Sequelize.CHAR(36),
      allowNull: true,
      references: { model: 'patients', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    if (!(await tableExists(queryInterface, 'maternity_newborns'))) {
      await queryInterface.createTable('maternity_newborns', {
        id: { type: Sequelize.CHAR(36), primaryKey: true },
        mother_patient_id: {
          type: Sequelize.CHAR(36),
          allowNull: false,
          references: { model: 'patients', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        child_patient_id: {
          type: Sequelize.CHAR(36),
          allowNull: false,
          unique: true,
          references: { model: 'patients', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        mother_visit_id: {
          type: Sequelize.CHAR(36),
          allowNull: false,
          references: { model: 'visits', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },
        episode_id: {
          type: Sequelize.CHAR(36),
          allowNull: true,
          references: { model: 'maternity_episodes', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },
        registered_from: {
          type: Sequelize.ENUM(
            'maternity_anw',
            'maternity_pnw',
            'maternity_icu',
            'maternity_nicu'
          ),
          allowNull: false,
        },
        date_time_of_birth: { type: Sequelize.DATE, allowNull: false },
        sex: { type: Sequelize.ENUM('male', 'female', 'other'), allowNull: false },
        given_name: { type: Sequelize.STRING(150), allowNull: true },
        birth_weight_grams: { type: Sequelize.INTEGER, allowNull: true },
        gestation_weeks: { type: Sequelize.INTEGER, allowNull: true },
        delivery_type: { type: Sequelize.STRING(100), allowNull: true },
        notes: { type: Sequelize.TEXT, allowNull: true },
        recorded_by: {
          type: Sequelize.CHAR(36),
          allowNull: false,
          references: { model: 'users', key: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'RESTRICT',
        },
        created_at: ts,
        updated_at: ts,
      });
      await queryInterface.addIndex('maternity_newborns', ['mother_patient_id']);
      await queryInterface.addIndex('maternity_newborns', ['mother_visit_id']);
    }

    if (await tableExists(queryInterface, 'maternity_nicu_records')) {
      await queryInterface.sequelize.query(`
        INSERT INTO maternity_newborns (
          id, mother_patient_id, child_patient_id, mother_visit_id, episode_id,
          registered_from, date_time_of_birth, sex, given_name, birth_weight_grams,
          gestation_weeks, delivery_type, notes, recorded_by, created_at, updated_at
        )
        SELECT
          UUID(), n.mother_patient_id, n.child_patient_id, n.mother_visit_id, NULL,
          'maternity_nicu', n.date_time_of_birth, n.sex, n.name, NULL,
          n.gestation_weeks, NULL, NULL, n.recorded_by, n.created_at, n.updated_at
        FROM maternity_nicu_records n
        WHERE n.child_patient_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM maternity_newborns m WHERE m.child_patient_id = n.child_patient_id
          )
      `);

      await queryInterface.sequelize.query(`
        UPDATE patients p
        INNER JOIN maternity_nicu_records n ON n.child_patient_id = p.id
        SET p.mother_patient_id = n.mother_patient_id
        WHERE p.mother_patient_id IS NULL
      `);
    }
  },

  async down(queryInterface) {
    if (await tableExists(queryInterface, 'maternity_newborns')) {
      await queryInterface.dropTable('maternity_newborns');
    }
    await removeColumnIfExists(queryInterface, 'patients', 'mother_patient_id');
  },
};
