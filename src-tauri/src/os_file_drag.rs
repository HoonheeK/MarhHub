use std::path::Path;

#[cfg(not(target_os = "windows"))]
pub fn start_file_drag(_file_path: &str) -> Result<bool, String> {
    Err("Native OS file drag-and-drop is only supported on Windows.".to_string())
}

#[cfg(target_os = "windows")]
pub fn start_file_drag(file_path: &str) -> Result<bool, String> {
    use windows::core::{implement, BOOL, HRESULT, PCWSTR};
    use windows::Win32::Foundation::{
        DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, HWND, S_OK,
    };
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{
        DoDragDrop, IDropSource, IDropSource_Impl, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE,
    };
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::UI::Shell::{ILCreateFromPathW, ILFree, IShellFolder, SHBindToParent};

    #[implement(IDropSource)]
    struct SimpleDropSource;

    impl IDropSource_Impl for SimpleDropSource_Impl {
        fn QueryContinueDrag(
            &self,
            fescapepressed: BOOL,
            grfkeystate: MODIFIERKEYS_FLAGS,
        ) -> HRESULT {
            if fescapepressed.as_bool() {
                return DRAGDROP_S_CANCEL;
            }
            if (grfkeystate.0 & MK_LBUTTON.0) == 0 {
                return DRAGDROP_S_DROP;
            }
            S_OK
        }

        fn GiveFeedback(&self, _dweffect: DROPEFFECT) -> HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    let trimmed = file_path.trim();
    if trimmed.is_empty() {
        return Err("File path is empty.".to_string());
    }
    let normalized = trimmed.replace('/', "\\");
    let path_obj = Path::new(&normalized);
    if !path_obj.exists() {
        return Err(format!("File does not exist: {normalized}"));
    }

    let wide: Vec<u16> = normalized
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let pidl = ILCreateFromPathW(PCWSTR(wide.as_ptr()));
        if pidl.is_null() {
            return Err(format!("Could not resolve Shell item for: {normalized}"));
        }

        struct PidlGuard(*mut windows::Win32::UI::Shell::Common::ITEMIDLIST);
        impl Drop for PidlGuard {
            fn drop(&mut self) {
                if !self.0.is_null() {
                    unsafe { ILFree(Some(self.0)) };
                }
            }
        }
        let _pidl_guard = PidlGuard(pidl);

        let mut child_pidl: *mut windows::Win32::UI::Shell::Common::ITEMIDLIST =
            std::ptr::null_mut();
        let parent_folder: IShellFolder = SHBindToParent(pidl, Some(&mut child_pidl))
            .map_err(|e| format!("SHBindToParent failed: {e}"))?;

        let child_slice = [child_pidl as *const windows::Win32::UI::Shell::Common::ITEMIDLIST];
        let data_object: IDataObject = parent_folder
            .GetUIObjectOf(HWND::default(), &child_slice, None)
            .map_err(|e| format!("GetUIObjectOf(IDataObject) failed: {e}"))?;

        let drop_source: IDropSource = SimpleDropSource.into();
        let mut effect = DROPEFFECT_NONE;
        let hr = DoDragDrop(&data_object, &drop_source, DROPEFFECT_COPY, &mut effect);

        if hr == DRAGDROP_S_DROP {
            Ok((effect.0 & DROPEFFECT_COPY.0) != 0)
        } else if hr == DRAGDROP_S_CANCEL {
            Ok(false)
        } else {
            Err(format!("DoDragDrop returned {:?}", hr))
        }
    }
}
