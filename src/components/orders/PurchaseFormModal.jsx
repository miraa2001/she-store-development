import { formatPickupDisplayLabel } from "../../lib/pickup";
import { useEffect, useMemo, useRef, useState } from "react";
import Stepper, { Step } from "../common/Stepper";
import { Sparkles, Trash2, Pencil, UserPlus, Search, Plus } from "lucide-react";
import PurchaseComposer from "../redesign/PurchaseComposer";
import FileUploadDropzone from "../common/FileUploadDropzone";
import ImageAnnotatorModal from "../common/ImageAnnotatorModal";
import LightboxModal from "./LightboxModal";
import { PURCHASE_CATEGORIES, normalizePurchaseCategories } from "../../lib/purchaseCategories";

export default function PurchaseFormModal({
  preview = false,
  quickCustomerOpen,
  open,
  formMode,
  formState,
  customers,
  customersLoading,
  formSaving,
  formAiRunning,
  formAiStatus,
  formUploadProgress,
  formError,
  newFilePreviews,
  maxImages,
  pickupOptions,
  onClose,
  onSubmit,
  onCustomerChange,
  onUpdateForm,
  onAddLinkInput,
  onRemoveLinkInput,
  onUpdateLinkValue,
  onAddNewImages,
  onAnalyzeWithGemini,
  onToggleExistingImageRemoval,
  onRemoveNewImage,
  onReplaceNewImage,
  onOpenAddCustomerModal,
  Icon
}) {
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerPicked, setCustomerPicked] = useState(false);
  const changingCustomer = useRef(false);
  const [imageEditor, setImageEditor] = useState({ open: false, index: -1, file: null });
  const [previewLightbox, setPreviewLightbox] = useState({ open: false, images: [], index: 0, title: "" });
  const previewImage = null;
  const setPreviewImage = () => {};

  useEffect(() => {
    if (!open) return;
    if (!changingCustomer.current || formState.customerId) setCustomerSearch(formState.customerName || "");
    changingCustomer.current = false;
    setCustomerPicked(Boolean(formState.customerId && formState.customerName));
    setPreviewLightbox({ open: false, images: [], index: 0, title: "" });
  }, [open, formState.customerId, formState.customerName]);

  const filteredCustomers = useMemo(() => {
    const needle = String(customerSearch || "").trim().toLowerCase();
    if (!needle) return [];
    return customers
      .filter((customer) => String(customer.name || "").toLowerCase().includes(needle))
      .slice(0, 8);
  }, [customerSearch, customers]);

  if (!open) return null;

  const isAddMode = formMode === "add";
  const isCustomerLocked = formMode === "edit";

  const handleStepperSubmit = async () => {
    const ok = await onSubmit({ preventDefault: () => {} });
    return ok;
  };

  const openImageEditor = (index) => {
    const targetFile = formState.newFiles?.[index];
    if (!targetFile) return;
    setImageEditor({ open: true, index, file: targetFile });
  };

  const closeImageEditor = () => {
    setImageEditor({ open: false, index: -1, file: null });
  };

  const handleSaveEditedImage = async (editedFile) => {
    if (typeof onReplaceNewImage === "function" && imageEditor.index >= 0) {
      onReplaceNewImage(imageEditor.index, editedFile);
    }
    closeImageEditor();
  };

  const openImagePreview = (images, index, title = "معاينة الصورة") => {
    const previewItems = Array.isArray(images) ? images : [];
    if (!previewItems.length) return;
    setPreviewLightbox({
      open: true,
      images: previewItems,
      index,
      title
    });
  };

  const detailsFields = (
    <div className="modal-grid-two">
      {!formState.orderId || formState.purchaseCategories?.length ? (
        <fieldset className="purchase-category-picker customer-field-full">
          <legend>تصنيفات المشترى</legend>
          <div>
            {PURCHASE_CATEGORIES.map(({ value, label }) => (
              <label key={value}>
                <input type="checkbox" checked={(formState.purchaseCategories || []).includes(value)} disabled={formSaving}
                  onChange={(event) => onUpdateForm({ purchaseCategories: normalizePurchaseCategories(event.target.checked
                    ? [...(formState.purchaseCategories || []), value]
                    : (formState.purchaseCategories || []).filter((category) => category !== value)) })} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="customer-field-full">مشترى شخصي
        <select disabled={formSaving || formState.personalLocked} value={formState.personalOwner || ""}
          onChange={e=>onUpdateForm({personalOwner:e.target.value,customerId:"",
            customerName:e.target.value?e.target.selectedOptions[0].text:"",pickupPoint:"من البيت"})}>
          <option value="" disabled={!isAddMode && !!formState.personalOwner}>زبون عادي</option>
          <option value="mira">ميرا</option><option value="rahaf">رهف</option>
          <option value="reem">ريم</option><option value="rawand">روند</option><option value="mama">ماما</option>
        </select>
      </label>
      {!formState.personalOwner && (<>
      <label className="customer-field-full">
        <span>{preview ? <><Search size={15}/> اسم الزبون</> : "اسم الزبون (بحث)"}</span>
        <input
          type="text"
          value={customerSearch}
          className={`${customerPicked ? "customer-picked-input" : ""} ${isCustomerLocked ? "customer-locked-input" : ""}`.trim()}
          onChange={(event) => {
            if (isCustomerLocked) return;
            const nextValue = event.target.value;
            setCustomerSearch(nextValue);
            if (customerPicked) {
              if (preview) {
                changingCustomer.current = true;
                onCustomerChange("");
              }
              setCustomerPicked(false);
            }
          }}
          placeholder="اكتبي اسم الزبون..."
          disabled={isCustomerLocked || customersLoading || formSaving}
        />
      </label>

      {customerPicked ? (
        <div className="customer-picked-note customer-field-full">
          {"\u062A\u0645 \u0627\u062E\u062A\u064A\u0627\u0631 \u0627\u0644\u0632\u0628\u0648\u0646 \u0628\u0646\u062C\u0627\u062D."}
        </div>
      ) : (
        <div
          className={`customer-search-results customer-field-full ${String(customerSearch || "").trim() ? "has-query" : ""} ${
            filteredCustomers.length ? "has-results" : ""
          }`}
        >
          {String(customerSearch || "").trim() ? (
            filteredCustomers.length ? (
              filteredCustomers.map((customer) => (
                <button
                  key={customer.id}
                  type="button"
                  className={`customer-search-item ${String(formState.customerId) === String(customer.id) ? "active" : ""}`}
                  onClick={() => {
                    onCustomerChange(customer.id);
                    setCustomerSearch(customer.name || "");
                    setCustomerPicked(true);
                  }}
                  disabled={formSaving}
                >
                  {customer.name}
                </button>
              ))
            ) : (
              <div className="customer-search-empty">
                {"\u0644\u0627 \u062A\u0648\u062C\u062F \u0646\u062A\u0627\u0626\u062C \u0645\u0637\u0627\u0628\u0642\u0629."}
              </div>
            )
          ) : (
            <div className="customer-search-empty" hidden={preview}>
              {"\u0627\u0628\u062F\u0626\u064A \u0628\u0643\u062A\u0627\u0628\u0629 \u0627\u0633\u0645 \u0627\u0644\u0632\u0628\u0648\u0646 \u0644\u0639\u0631\u0636 \u0627\u0644\u0646\u062A\u0627\u0626\u062C."}
            </div>
          )}

          <button
            type="button"
            className="customer-add-btn"
            onClick={() => onOpenAddCustomerModal?.(customerSearch)}
            disabled={formSaving}
          >{preview ? <><UserPlus size={16}/> إضافة زبون جديد</> : "+ إضافة زبون جديد"}</button>
        </div>
      )}

      <label>
        <span>{preview ? "قائمة العملاء" : "الزبون"}</span>
        <select
          value={formState.customerId}
          onChange={(event) => {
            if (isCustomerLocked) return;
            const customerId = event.target.value;
            onCustomerChange(customerId);
            const selected = customers.find((customer) => String(customer.id) === String(customerId));
            setCustomerSearch(selected?.name || "");
            setCustomerPicked(Boolean(customerId && selected?.name));
          }}
          disabled={isCustomerLocked || customersLoading || formSaving}
        >
          <option value="">اختاري الزبون</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </label>
      </>)}
      <label>
        <span>عدد القطع</span>
        <input
          type="number"
          min="1"
          max="200"
          value={formState.qty}
          onChange={(event) => onUpdateForm({ qty: event.target.value })}
          disabled={formSaving}
        />
      </label>

      <label>
        <span>{preview ? "السعر الأصلي (₪)" : "السعر"}</span>
        <input
          type="number"
          step="0.01"
          min="0"
          value={formState.price}
          onChange={(event) => {
            const nextPrice = event.target.value;
            if (formMode === "add") {
              onUpdateForm({ price: nextPrice, paidPrice: nextPrice });
              return;
            }
            onUpdateForm({ price: nextPrice });
          }}
          disabled={formSaving}
        />
      </label>

      <label>
        <span>{preview ? "المتفق عليه (₪)" : "المدفوع"}</span>
        <input
          type="number"
          step="0.01"
          min="0"
          value={formState.paidPrice}
          onChange={(event) => onUpdateForm({ paidPrice: event.target.value })}
          disabled={formSaving}
        />
      </label>

      <label>
        <span>مكان الاستلام</span>
        <select
          value={formState.pickupPoint}
          onChange={(event) => onUpdateForm({ pickupPoint: event.target.value })}
          disabled={formSaving || !!formState.personalOwner}
        >
          <option value="">اختاري مكان الاستلام</option>
          {pickupOptions.map((option) => (
            <option key={option} value={option}>
              {formatPickupDisplayLabel(option)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  const noteField = (
    <label>
      <span>ملاحظة</span>
      <textarea
        value={formState.note}
        onChange={(event) => onUpdateForm({ note: event.target.value })}
        placeholder="اكتبي أي ملاحظة..."
        disabled={formSaving}
      />
    </label>
  );

  const linksSection = (
    <>
      <div className="modal-links-head">
        <strong>روابط السلة</strong>
        <div className="row-inline">
          <button type="button" className="btn-ghost-light" onClick={onAddLinkInput} disabled={formSaving}>
            {preview ? <><Plus size={16}/> إضافة رابط</> : "+ رابط"}
          </button>
          {!preview && <button
            type="button"
            className="btn-ghost-light"
            onClick={onRemoveLinkInput}
            disabled={formSaving || formState.links.length <= 1}
          >
            − رابط
          </button>}
        </div>
      </div>

      <div className="modal-links-grid">
        {formState.links.map((link, index) => (
          <div key={`form-link-${index}`} style={preview ? undefined : {display:"contents"}} className="pc-link">
          <input
            dir={preview ? "ltr" : undefined}
            aria-label={`رابط ${index + 1}`}
            value={link}
            onChange={(event) => onUpdateLinkValue(index, event.target.value)}
            placeholder={`رابط ${index + 1}`}
            disabled={formSaving}
          />
          {preview && <button type="button" aria-label={`حذف الرابط ${index+1}`} disabled={formSaving}
            onClick={() => onUpdateForm({links:formState.links.length === 1 ? [""] : formState.links.filter((_,i) => i !== index)})}><Trash2 size={16}/></button>}
          </div>
        ))}
      </div>
    </>
  );

  const imagesSection = (
    <div className="modal-images-wrap">
      <div className="modal-images-head">
        <strong>
          الصور ({formState.newFiles.length + (preview ? formState.existingImages.length - formState.removeImageIds.length : 0)}/{maxImages})
        </strong>
        <div className="modal-images-actions">
          <button
            type="button"
            className="btn-ghost-light"
            onClick={onAnalyzeWithGemini}
            disabled={formSaving || formAiRunning}
          >
            {preview && <Sparkles size={16}/>}{formAiRunning ? "جاري التحليل..." : preview ? "حساب السعر بالذكاء الاصطناعي" : "تحليل المجموع"}
          </button>
        </div>
      </div>

      <FileUploadDropzone
        preview={preview}
        disabled={formSaving || formAiRunning || (preview && (imageEditor.open || previewLightbox.open))}
        onFilesSelected={onAddNewImages}
        currentCount={formState.newFiles.length}
        maxImages={maxImages}
      />

      {formMode === "edit" && formState.existingImages.length ? (
        <div className="modal-existing-images">
          {formState.existingImages.map((img, index) => {
            const removed = formState.removeImageIds.includes(img.id);
            return (
              <div key={img.id} className={`modal-existing-image ${removed ? "removed" : ""}`}>
                <button
                  type="button"
                  className="modal-image-preview-btn"
                  onClick={() => openImagePreview(formState.existingImages, index, "الصور الحالية")}
                  disabled={formSaving || formAiRunning}
                  aria-label="فتح الصورة"
                >
                <img src={img.url} alt="صورة موجودة" />
                <span>{removed ? "سيتم الحذف" : "موجودة"}</span>
              </button>
              <button
                type="button"
                className={`modal-existing-image-toggle ${removed ? "is-danger" : ""}`}
                onClick={() => onToggleExistingImageRemoval(img.id)}
                disabled={formSaving || formAiRunning}
              >
                {removed ? "تراجع" : "حذف"}
              </button>
            </div>
            );
          })}
        </div>
      ) : null}

      {formState.newFiles.length ? (
        <div className="modal-new-images">
          {newFilePreviews.map((item, index) => (
            <div key={item.key} className="modal-new-image">
              <button
                type="button"
                className="modal-image-preview-btn"
                onClick={() => openImagePreview(newFilePreviews, index, "الصور الجديدة")}
                disabled={formSaving || formAiRunning}
                aria-label="فتح معاينة الصورة"
              >
                <img src={item.url} alt="صورة جديدة" />
              </button>
              <div className="modal-new-image-actions">
                <button
                  type="button"
                  onClick={() => openImageEditor(index)}
                  aria-label={preview ? "تعديل الصورة" : undefined}
                  disabled={formSaving || formAiRunning}
                >
                  {preview ? <Pencil size={16} aria-label="تعديل الصورة"/> : "تعديل"}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveNewImage(index)}
                  aria-label={preview ? "حذف الصورة" : undefined}
                  disabled={formSaving || formAiRunning}
                >
                  {preview ? <Trash2 size={16} aria-label="حذف الصورة"/> : "حذف"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className={preview ? "purchase-modal-backdrop pc-overlay" : "purchase-modal-backdrop"}>
      {preview ? <PurchaseComposer add={isAddMode} state={formState} details={detailsFields}
        notes={<>{noteField}{linksSection}</>} images={imagesSection} previews={newFilePreviews}
        onPreview={openImagePreview} onSubmit={onSubmit} onClose={onClose}
        saving={formSaving} analyzing={formAiRunning} ai={formAiStatus} progress={formUploadProgress}
        error={formError} nested={quickCustomerOpen || imageEditor.open || previewLightbox.open}/> :
      <div className="purchase-modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="purchase-modal-head">
          <h3>{isAddMode ? "إضافة مشترى" : "تعديل المشترى"}</h3>
          <button type="button" className="icon-btn tiny" onClick={onClose}>
            <Icon name="close" className="icon" />
          </button>
        </div>

        {isAddMode ? (
          <div className="purchase-modal-body purchase-modal-body-stepper">
            <Stepper
              initialStep={1}
              onStepChange={() => {}}
              onFinalStepCompleted={handleStepperSubmit}
              backButtonText="السابق"
              nextButtonText="التالي"
              completeButtonText={formSaving ? "جاري الحفظ..." : "حفظ"}
              nextButtonProps={{ disabled: formSaving || formAiRunning }}
              backButtonProps={{ disabled: formSaving || formAiRunning }}
            >
              <Step>
                <h4 className="step-section-title">معلومات الطلب</h4>
                {detailsFields}
              </Step>
              <Step>
                <h4 className="step-section-title">ملاحظات وروابط</h4>
                {noteField}
                {linksSection}
              </Step>
              <Step>
                <h4 className="step-section-title">الصور</h4>
                {imagesSection}
              </Step>
              <Step>
                <h4 className="step-section-title">مراجعة وحفظ</h4>
                <div className="modal-help">راجعي البيانات ثم اضغطي حفظ.</div>
                {formAiStatus.text ? (
                  <div className={`modal-help ${formAiStatus.isError ? "modal-help-error" : ""}`}>{formAiStatus.text}</div>
                ) : null}
                {formUploadProgress ? <div className="modal-help">{formUploadProgress}</div> : null}
                {formError ? <div className="modal-error">{formError}</div> : null}
              </Step>
            </Stepper>
          </div>
        ) : (
          <form className="purchase-modal-body" onSubmit={onSubmit}>
            {detailsFields}
            {noteField}
            {linksSection}
            {imagesSection}

            {formAiStatus.text ? (
              <div className={`modal-help ${formAiStatus.isError ? "modal-help-error" : ""}`}>{formAiStatus.text}</div>
            ) : null}
            {formUploadProgress ? <div className="modal-help">{formUploadProgress}</div> : null}
            {formError ? <div className="modal-error">{formError}</div> : null}

            <div className="purchase-modal-foot">
              <button type="submit" className="btn-primary" disabled={formSaving || formAiRunning}>
                {formSaving ? "جاري الحفظ..." : "حفظ"}
              </button>
              <button type="button" className="btn-ghost-light" onClick={onClose} disabled={formSaving || formAiRunning}>
                إلغاء
              </button>
            </div>
          </form>
        )}
      </div>}

      {previewImage ? (
        <div className="purchase-modal-backdrop image-preview-backdrop" onClick={() => setPreviewImage(null)}>
          <div className="purchase-modal-card image-preview-card" onClick={(event) => event.stopPropagation()}>
            <div className="purchase-modal-head">
              <h3>معاينة الصورة</h3>
              <button type="button" className="icon-btn tiny" onClick={() => setPreviewImage(null)}>
                <Icon name="close" className="icon" />
              </button>
            </div>
            <div className="image-preview-body">
              <img src={previewImage.url} alt="معاينة الصورة" key={previewImage.key} />
            </div>
          </div>
        </div>
      ) : null}

      <LightboxModal
        lightbox={previewLightbox}
        onClose={() => setPreviewLightbox({ open: false, images: [], index: 0, title: "" })}
        onPrev={() => setPreviewLightbox((prev) => ({ ...prev, index: prev.index - 1 }))}
        onNext={() => setPreviewLightbox((prev) => ({ ...prev, index: prev.index + 1 }))}
        Icon={Icon}
      />

      <ImageAnnotatorModal
        preview={preview}
        open={imageEditor.open}
        file={imageEditor.file}
        onClose={closeImageEditor}
        onSave={handleSaveEditedImage}
        disabled={formSaving || formAiRunning}
        Icon={Icon}
      />
    </div>
  );
}
