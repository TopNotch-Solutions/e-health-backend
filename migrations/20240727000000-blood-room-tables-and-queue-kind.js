'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const queue = await queryInterface.describeTable('queue_entries');
    if (!queue.queue_kind) {
      await queryInterface.addColumn('queue_entries', 'queue_kind', {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: 'routed',
      });
    }

    await queryInterface.createTable('blood_orders', {
      id: { type: Sequelize.CHAR(36), primaryKey: true },
      visit_id: {
        type: Sequelize.CHAR(36),
        allowNull: false,
        references: { model: 'visits', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      consultation_id: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'consultations', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      requested_by: {
        type: Sequelize.CHAR(36),
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      return_department: { type: Sequelize.STRING(50), allowNull: false },
      clinical_notes: { type: Sequelize.TEXT, allowNull: true },
      tests: { type: Sequelize.JSON, allowNull: false },
      is_emergency: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'pending_collection' },
      queue_entry_id: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'queue_entries', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      completed_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
    });

    await queryInterface.addIndex('blood_orders', ['visit_id']);
    await queryInterface.addIndex('blood_orders', ['status']);
    await queryInterface.addIndex('blood_orders', ['queue_entry_id']);

    await queryInterface.createTable('blood_samples', {
      id: { type: Sequelize.CHAR(36), primaryKey: true },
      blood_order_id: {
        type: Sequelize.CHAR(36),
        allowNull: false,
        references: { model: 'blood_orders', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      barcode: { type: Sequelize.STRING(64), allowNull: false, unique: true },
      collected_by: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      collected_at: { type: Sequelize.DATE, allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'collected' },
      rejection_reason: { type: Sequelize.TEXT, allowNull: true },
      rejected_by: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      rejected_at: { type: Sequelize.DATE, allowNull: true },
      retained_until: { type: Sequelize.DATE, allowNull: true },
      disposed_by: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      disposed_at: { type: Sequelize.DATE, allowNull: true },
      disposal_notes: { type: Sequelize.TEXT, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
    });

    await queryInterface.addIndex('blood_samples', ['blood_order_id']);
    await queryInterface.addIndex('blood_samples', ['status']);

    await queryInterface.createTable('blood_results', {
      id: { type: Sequelize.CHAR(36), primaryKey: true },
      blood_order_id: {
        type: Sequelize.CHAR(36),
        allowNull: false,
        references: { model: 'blood_orders', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      blood_sample_id: {
        type: Sequelize.CHAR(36),
        allowNull: true,
        references: { model: 'blood_samples', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      test_id: { type: Sequelize.STRING(80), allowNull: false },
      test_name: { type: Sequelize.STRING(255), allowNull: false },
      value: { type: Sequelize.STRING(120), allowNull: false },
      unit: { type: Sequelize.STRING(40), allowNull: true },
      flag: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'normal' },
      reference_range: { type: Sequelize.STRING(80), allowNull: true },
      notes: { type: Sequelize.TEXT, allowNull: true },
      entered_by: {
        type: Sequelize.CHAR(36),
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      confirmed_at: { type: Sequelize.DATE, allowNull: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });

    await queryInterface.addIndex('blood_results', ['blood_order_id']);
    await queryInterface.addIndex('blood_results', ['blood_sample_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('blood_results');
    await queryInterface.dropTable('blood_samples');
    await queryInterface.dropTable('blood_orders');
    const queue = await queryInterface.describeTable('queue_entries');
    if (queue.queue_kind) {
      await queryInterface.removeColumn('queue_entries', 'queue_kind');
    }
  },
};
