import { NextResponse } from 'next/server';
import { db } from '@/db';
import { systemSettings } from '@/db/schema';
import { eq } from 'drizzle-orm';
import {
  employeeHasAnyPermission,
  NO_STORE_HEADERS,
  requireApiAuth,
} from '@/lib/apiAuthGuard';
import { normalizeCompanyReportProfile } from '@/utils/printReportHeader';
import {
  normalizeWithdrawalCategories,
  WITHDRAWAL_CATEGORIES_SETTING_KEY,
} from '@/utils/withdrawalCategories';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const authResult = await requireApiAuth(req);
    if (!authResult.ok) return authResult.response;

    const rows = await db.select().from(systemSettings);
    
    // Map key-value pairs into a clean dictionary
    const settingsDict: Record<string, string> = {};
    rows.forEach((row) => {
      settingsDict[row.key] = row.value;
    });

    // Default admin passcode if not yet configured
    if (!settingsDict['admin_passcode']) {
      settingsDict['admin_passcode'] = '2026';
      // Auto-initialize in DB safely
      try {
        await db.insert(systemSettings).values({
          key: 'admin_passcode',
          value: '2026',
          description: 'رمز أمان الإدارة العامة لعمليات الحذف وتفريغ سلة المهملات',
          updatedBy: 'النظام'
        }).onConflictDoNothing();
      } catch (insertErr) {
        console.warn('Initial admin_passcode auto-init skipped:', insertErr);
      }
    }

    const resolvedCompanyProfile = normalizeCompanyReportProfile({
      companyName: settingsDict['company_name'],
      companyAddress: settingsDict['company_address'],
      companyPhone: settingsDict['company_phone'],
      companyActivity: settingsDict['company_activity'],
      managerName: settingsDict['manager_name'],
    });

    const canReadAdminPasscode = employeeHasAnyPermission(authResult.employee, [
      'SETTINGS_MANAGE',
      'DEBT_LEDGER_MANAGE',
    ]);
    const canReadResetPasscode = employeeHasAnyPermission(authResult.employee, [
      'SETTINGS_MANAGE',
    ]);
    const canReadPrivacyPasscode = employeeHasAnyPermission(authResult.employee, [
      'PRIVACY_VIEW_SENSITIVE',
      'SETTINGS_MANAGE',
    ]);
    const safeSettingsDict: Record<string, string> = { ...settingsDict };
    if (!canReadAdminPasscode) delete safeSettingsDict['admin_passcode'];
    if (!canReadResetPasscode) delete safeSettingsDict['reset_passcode'];
    if (!canReadPrivacyPasscode) delete safeSettingsDict['privacy_passcode'];

    return NextResponse.json(
      {
        success: true,
        settings: {
          ...(canReadAdminPasscode ? { adminPasscode: settingsDict['admin_passcode'] || '2026' } : {}),
          ...(canReadResetPasscode
            ? { resetPasscode: settingsDict['reset_passcode'] || settingsDict['admin_passcode'] || '2026' }
            : {}),
          ...(canReadPrivacyPasscode
            ? { privacyPasscode: settingsDict['privacy_passcode'] || settingsDict['admin_passcode'] || '2026' }
            : {}),
          privacyAutoHideSeconds:
            settingsDict['privacy_auto_hide_seconds'] !== undefined
              ? Number(settingsDict['privacy_auto_hide_seconds'])
              : 30,
          companyName: resolvedCompanyProfile.companyName,
          companyAddress: resolvedCompanyProfile.companyAddress,
          companyPhone: resolvedCompanyProfile.companyPhone,
          companyActivity: resolvedCompanyProfile.companyActivity,
          managerName: resolvedCompanyProfile.managerName,
          defaultCity: settingsDict['default_city'] || 'سامراء',
          usdExchangeRatePer100: settingsDict['usd_exchange_rate_per_100']
            ? Number(settingsDict['usd_exchange_rate_per_100'])
            : 153000,
          usdExchangeRateUpdatedAt: settingsDict['usd_exchange_rate_updated_at'] || '',
          companyProfile: resolvedCompanyProfile,
          withdrawalCategories: normalizeWithdrawalCategories(
            settingsDict[WITHDRAWAL_CATEGORIES_SETTING_KEY]
          ),
          ...safeSettingsDict,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error('Error fetching settings:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'تعذر جلب إعدادات النظام من قاعدة البيانات',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  try {
    const authResult = await requireApiAuth(request, {
      requiredPermissions: ['SETTINGS_MANAGE'],
    });
    if (!authResult.ok) return authResult.response;

    const body = await request.json();
    const { key, value, adminPasscode, resetPasscode, privacyPasscode, autoHideSeconds } = body;
    // Always derive actor name from verified server session, never trust client-supplied updatedBy
    const updatedBy = authResult.employee?.name || 'مدير النظام';

    // Handle company profile update for reports and branding
    if (body.companyProfile && typeof body.companyProfile === 'object') {
      const rawCompanyName = String(body.companyProfile.companyName ?? '').trim();
      if (!rawCompanyName) {
        return NextResponse.json(
          { success: false, message: 'يرجى كتابة اسم الشركة الرسمي' },
          { status: 400 }
        );
      }

      const normalizedProfile = normalizeCompanyReportProfile(body.companyProfile);
      const safeUpdatedBy = String(updatedBy || 'مدير النظام').trim().slice(0, 120) || 'مدير النظام';
      const now = new Date();
      const updates = [
        {
          key: 'company_name',
          value: normalizedProfile.companyName,
          desc: 'اسم الشركة الرسمي في المطبوعات والتقارير'
        },
        {
          key: 'company_address',
          value: normalizedProfile.companyAddress,
          desc: 'عنوان الشركة المعتمد في التقارير'
        },
        {
          key: 'company_phone',
          value: normalizedProfile.companyPhone,
          desc: 'الهاتف المعتمد للإدارة في التقارير'
        },
        {
          key: 'company_activity',
          value: normalizedProfile.companyActivity ?? '',
          desc: 'نشاط الشركة ومجال عملها'
        },
        {
          key: 'manager_name',
          value: normalizedProfile.managerName ?? '',
          desc: 'اسم المدير التنفيذي للمصادقة على التقارير'
        },
      ];

      for (const item of updates) {
        await db.insert(systemSettings).values({
          key: item.key,
          value: item.value,
          description: item.desc,
          updatedAt: now,
          updatedBy: safeUpdatedBy
        }).onConflictDoUpdate({
          target: systemSettings.key,
          set: { value: item.value, updatedAt: now, updatedBy: safeUpdatedBy }
        });
      }

      return NextResponse.json({
        success: true,
        message: 'تم حفظ وتحديث بيانات وهوية الشركة في قاعدة البيانات بنجاح',
        companyProfile: normalizedProfile
      });
    }

    // Handle custom withdrawal categories update
    if (Array.isArray(body.withdrawalCategories)) {
      const hasValidLabel = body.withdrawalCategories.some(
        (item: unknown) =>
          item &&
          typeof item === 'object' &&
          String((item as Record<string, unknown>).label ?? '').trim().length > 0
      );
      if (!hasValidLabel) {
        return NextResponse.json(
          { success: false, message: 'يرجى إضافة بند سحب واحد صالح على الأقل' },
          { status: 400 }
        );
      }

      const normalizedCategories = normalizeWithdrawalCategories(body.withdrawalCategories);
      const safeUpdatedBy = String(updatedBy || 'مدير النظام').trim().slice(0, 120) || 'مدير النظام';
      const now = new Date();

      await db
        .insert(systemSettings)
        .values({
          key: WITHDRAWAL_CATEGORIES_SETTING_KEY,
          value: JSON.stringify(normalizedCategories),
          description: 'قائمة بنود السحب المخصصة (نوع السحب / بند القيد) القابلة للتعديل من الإعدادات',
          updatedAt: now,
          updatedBy: safeUpdatedBy,
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            value: JSON.stringify(normalizedCategories),
            updatedAt: now,
            updatedBy: safeUpdatedBy,
          },
        });

      return NextResponse.json({
        success: true,
        message: 'تم حفظ وتحديث بنود السحب المخصصة في قاعدة البيانات بنجاح',
        withdrawalCategories: normalizedCategories,
      });
    }

    // Handle USD exchange rate update if provided
    const newRate = body.exchangeRatePer100 !== undefined
      ? body.exchangeRatePer100
      : (body.usdExchangeRatePer100 !== undefined
          ? body.usdExchangeRatePer100
          : (key === 'usd_exchange_rate_per_100' ? value : undefined));

    if (newRate !== undefined) {
      const numRate = Number(newRate);
      if (isNaN(numRate) || numRate <= 0) {
        return NextResponse.json(
          { success: false, message: 'سعر الصرف يجب أن يكون رقماً موجباً أكبر من الصفر' },
          { status: 400 }
        );
      }
      const now = new Date();
      const roundedRate = Math.round(numRate);

      await db.insert(systemSettings).values({
        key: 'usd_exchange_rate_per_100',
        value: String(roundedRate),
        description: 'سعر صرف 100 دولار أمريكي مقابل الدينار العراقي',
        updatedAt: now,
        updatedBy: String(updatedBy)
      }).onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: String(roundedRate), updatedAt: now, updatedBy: String(updatedBy) }
      });

      await db.insert(systemSettings).values({
        key: 'usd_exchange_rate_updated_at',
        value: now.toISOString(),
        description: 'تاريخ وتوقيت آخر تحديث لسعر صرف الدولار',
        updatedAt: now,
        updatedBy: String(updatedBy)
      }).onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: now.toISOString(), updatedAt: now, updatedBy: String(updatedBy) }
      });

      return NextResponse.json({
        success: true,
        message: 'تم تحديث سعر صرف الدولار بنجاح في قاعدة البيانات',
        usdExchangeRatePer100: roundedRate,
        usdExchangeRateUpdatedAt: now.toISOString()
      });
    }

    // Handle batch privacy settings update if provided
    if (privacyPasscode !== undefined || autoHideSeconds !== undefined) {
      if (privacyPasscode !== undefined) {
        const cleanPass = String(privacyPasscode).trim();
        if (cleanPass.length >= 4) {
          await db.insert(systemSettings).values({
            key: 'privacy_passcode',
            value: cleanPass,
            description: 'رمز مرور فك حجب الأرقام والبيانات المالية',
            updatedAt: new Date(),
            updatedBy: String(updatedBy)
          }).onConflictDoUpdate({
            target: systemSettings.key,
            set: { value: cleanPass, updatedAt: new Date(), updatedBy: String(updatedBy) }
          });

          // Also keep admin_passcode in sync
          await db.insert(systemSettings).values({
            key: 'admin_passcode',
            value: cleanPass,
            description: 'رمز أمان الإدارة العامة لعمليات الحذف وتفريغ سلة المهملات',
            updatedAt: new Date(),
            updatedBy: String(updatedBy)
          }).onConflictDoUpdate({
            target: systemSettings.key,
            set: { value: cleanPass, updatedAt: new Date(), updatedBy: String(updatedBy) }
          });
        }
      }

      if (autoHideSeconds !== undefined && autoHideSeconds !== null) {
        const numSec = Number(autoHideSeconds);
        const secVal = String(isNaN(numSec) ? 30 : numSec);
        await db.insert(systemSettings).values({
          key: 'privacy_auto_hide_seconds',
          value: secVal,
          description: 'المهلة الزمنية بالثواني للإخفاء التلقائي للأرقام المكشوفة',
          updatedAt: new Date(),
          updatedBy: String(updatedBy)
        }).onConflictDoUpdate({
          target: systemSettings.key,
          set: { value: secVal, updatedAt: new Date(), updatedBy: String(updatedBy) }
        });
      }

      return NextResponse.json({
        success: true,
        message: 'تم حفظ وتحديث إعدادات الخصوصية والأمان بنجاح في قاعدة البيانات',
        privacyPasscode,
        autoHideSeconds
      });
    }

    const ALLOWED_DIRECT_SETTING_KEYS = new Set([
      'admin_passcode',
      'reset_passcode',
      'privacy_passcode',
      'privacy_auto_hide_seconds',
      'default_city',
    ]);
    const targetKey = String(key || (resetPasscode ? 'reset_passcode' : 'admin_passcode')).trim();
    if (!ALLOWED_DIRECT_SETTING_KEYS.has(targetKey)) {
      return NextResponse.json(
        { success: false, message: 'مفتاح الإعداد غير مسموح بتعديله عبر هذا المسار' },
        { status: 403 }
      );
    }

    if (targetKey === 'reset_passcode' && !authResult.employee?.isSuperAdmin) {
      return NextResponse.json(
        { success: false, message: 'تغيير رمز تصفير قاعدة البيانات محصور بمدير النظام فقط' },
        { status: 403 }
      );
    }

    const targetValue = value !== undefined ? String(value) : (resetPasscode ? String(resetPasscode) : (adminPasscode ? String(adminPasscode) : ''));

    if (!targetValue || targetValue.trim().length < 4) {
      return NextResponse.json(
        { success: false, message: 'رمز الأمان / كلمة المرور يجب أن تتكون من 4 خانات على الأقل' },
        { status: 400 }
      );
    }

    const cleanValue = targetValue.trim().slice(0, 128);

    // Upsert into systemSettings
    await db
      .insert(systemSettings)
      .values({
        key: targetKey,
        value: cleanValue,
        description: targetKey === 'reset_passcode'
          ? 'كلمة مرور تأكيد تصفير وتهيئة قاعدة البيانات المركزية'
          : (targetKey === 'admin_passcode' ? 'رمز أمان الإدارة العامة لعمليات الحذف وتفريغ سلة المهملات' : 'إعدادات النظام'),
        updatedAt: new Date(),
        updatedBy: String(updatedBy)
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: cleanValue,
          updatedAt: new Date(),
          updatedBy: String(updatedBy)
        }
      });

    return NextResponse.json({
      success: true,
      message: targetKey === 'reset_passcode'
        ? 'تم حفظ وتحديث كلمة مرور تصفير البيانات بنجاح في قاعدة البيانات'
        : 'تم حفظ وتحديث رمز المرور السري بنجاح في قاعدة البيانات',
      key: targetKey,
      value: cleanValue,
      resetPasscode: targetKey === 'reset_passcode' ? cleanValue : undefined
    });
  } catch (error: unknown) {
    console.error('Error updating settings in database:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'تعذر حفظ الإعدادات في قاعدة البيانات'
      },
      { status: 500 }
    );
  }
}
