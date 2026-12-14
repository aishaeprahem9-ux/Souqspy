import React from 'react';
import { ArrowLeft, ArrowRight, FileText, ShieldCheck, RotateCcw } from 'lucide-react';
import type { Language } from '../types';

export type LegalPageType = 'privacy' | 'terms' | 'refund';

interface LegalPagesProps {
  page: LegalPageType;
  lang: Language;
  onBack: () => void;
  onNavigateLegal: (page: LegalPageType) => void;
}

export const LegalPages: React.FC<LegalPagesProps> = ({
  page,
  lang,
  onBack,
  onNavigateLegal,
}) => {
  const isRtl = lang === 'ar';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 hover:text-slate-900"
          >
            {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{isRtl ? 'العودة للرئيسية' : 'Back to Home'}</span>
          </button>
          <span className="text-base font-black tracking-tight text-slate-900">SouqSpy</span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap gap-2 mb-6">
          <button
            type="button"
            onClick={() => onNavigateLegal('privacy')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-bold border transition ${
              page === 'privacy'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isRtl ? 'سياسة الخصوصية' : 'Privacy Policy'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateLegal('terms')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-bold border transition ${
              page === 'terms'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{isRtl ? 'الشروط والأحكام' : 'Terms & Conditions'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateLegal('refund')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-bold border transition ${
              page === 'refund'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isRtl ? 'سياسة الاسترداد' : 'Refund Policy'}</span>
          </button>
        </div>

        <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6 leading-relaxed">
          {page === 'privacy' && (
            <>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
                {isRtl ? 'سياسة الخصوصية — SouqSpy' : 'Privacy Policy — SouqSpy'}
              </h1>
              <p className="text-sm text-slate-500">
                {isRtl ? 'آخر تحديث: ديسمبر 2026' : 'Last updated: December 2026'}
              </p>
              <section className="space-y-3 text-sm sm:text-base text-slate-700">
                <p>
                  نحن في منصة SouqSpy (souqspy.com) نحترم خصوصيتك ونلتزم بحماية بياناتك الشخصية
                  وفق أعلى معايير الأمان الرقمي.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">1. البيانات التي نجمعها</h2>
                <p>
                  عند تسجيل الدخول أو الاشتراك، نجمع الاسم والبريد الإلكتروني ورقم الهاتف (عند
                  الدفع عبر DaftarCash للمحافظ المصرية وإنستاباي) لإتمام وتفعيل اشتراكك تلقائياً فقط.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">2. أمان المدفوعات</h2>
                <p>
                  تتم جميع عمليات الدفع إلكترونياً عبر بوابات دفع معتمدة ومشفرة (DaftarCash و
                  Paddle و USDT TRC20). لا نقوم بتخزين أي بيانات بطاقات بنكية أو أرقام سرية للمحافظ
                  الإلكترونية على خوادمنا.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">3. مشاركة البيانات</h2>
                <p>
                  لا نبيع أو نؤجر أو نشارك بيانات عملائنا مع أي طرف ثالث إلا بالقدر اللازم لتنفيذ
                  عملية الدفع أو الامتثال للمتطلبات القانونية.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">4. التواصل معنا</h2>
                <p>
                  لأي استفسارات حول الخصوصية أو لطلب حذف حسابك وبياناتك، يمكنك مراسلتنا عبر
                  البريد الإلكتروني الرسمي: support@souqspy.com.
                </p>
              </section>
            </>
          )}

          {page === 'terms' && (
            <>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
                {isRtl ? 'الشروط والأحكام — SouqSpy' : 'Terms & Conditions — SouqSpy'}
              </h1>
              <p className="text-sm text-slate-500">
                {isRtl ? 'آخر تحديث: ديسمبر 2026' : 'Last updated: December 2026'}
              </p>
              <section className="space-y-3 text-sm sm:text-base text-slate-700">
                <p>
                  باستخدامك لمنصة SouqSpy (souqspy.com) فإنك توافق على الالتزام بالشروط والأحكام
                  التالية المنظمة للوصول إلى أدوات تحليل الإعلانات والأسواق.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">1. طبيعة الخدمة والاشتراكات</h2>
                <p>
                  توفر المنصة 3 باقات اشتراك شهرية (30 يوماً) مدفوعة تلقائياً: Basic ($19)، و
                  Pro ($48)، و Agency ($140). تُعرض الأسعار للمستخدمين داخل مصر بالجنيه المصري
                  المحدّث يومياً تلقائياً حسب سعر صرف الدولار.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">2. التفعيل والتجديد التلقائي</h2>
                <p>
                  يتم تفعيل الاشتراك تلقائياً فور تأكيد الدفع من منصة DaftarCash أو Paddle أو شبكة
                  USDT TRC20. عند التجديد قبل انتهاء الاشتراك يتم تمديد الصلاحية لمدة 30 يوماً
                  إضافية.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">3. الاستخدام العادل</h2>
                <p>
                  يُحظر إساءة استخدام الحساب أو مشاركة بيانات الدخول خارج نطاق الحسابات الفرعية
                  المسموح بها في باقة Agency. نحتفظ بحق تعليق الحسابات المخالفة.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">4. المدفوعات بالعملات الرقمية</h2>
                <p>
                  عند اختيار الدفع بـ USDT يجب الإرسال حصرياً عبر شبكة TRC20 إلى العنوان الفريد
                  المولّد للطلب فقط. المنصة غير مسؤولة عن أي تحويل يتم عبر شبكة مختلفة.
                </p>
              </section>
            </>
          )}

          {page === 'refund' && (
            <>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
                {isRtl ? 'سياسة الاسترداد — SouqSpy' : 'Refund Policy — SouqSpy'}
              </h1>
              <p className="text-sm text-slate-500">
                {isRtl ? 'آخر تحديث: ديسمبر 2026' : 'Last updated: December 2026'}
              </p>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-sm sm:text-base">
                يتم رد المبلغ خلال 3 أيام عمل لو لم يتم استخدام الخدمة
              </div>
              <section className="space-y-3 text-sm sm:text-base text-slate-700">
                <h2 className="text-lg font-bold text-slate-900 pt-2">1. شروط الاسترداد</h2>
                <p>
                  يحق للعميل طلب استرداد كامل المبلغ المدفوع في حال لم يتم استخدام أدوات المنصة أو
                  عمليات البحث بعد تفعيل الاشتراك.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">2. طريقة ومدة رد المبلغ</h2>
                <p>
                  بعد مراجعة الطلب والتأكد من عدم استخدام الخدمة، يتم رد المبلغ إلى نفس وسيلة الدفع
                  المستخدمة (محفظة WE Pay / فودافون كاش / إنستاباي عبر DaftarCash أو USDT TRC20 أو
                  Paddle) خلال 3 أيام عمل.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">3. حالات عدم الاسترداد</h2>
                <p>
                  لا يشمل الاسترداد الاشتراكات التي تم استهلاك عمليات البحث أو أدوات التحليل فيها،
                  أو المدفوعات المرسلة بالخطأ عبر شبكة عملات رقمية غير TRC20.
                </p>
                <h2 className="text-lg font-bold text-slate-900 pt-2">4. تقديم طلب استرداد</h2>
                <p>
                  لتقديم طلب استرداد، تواصل معنا عبر البريد الإلكتروني support@souqspy.com مع
                  إرفاق رقم الطلب (Order ID) المسجل في حسابك.
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
};
