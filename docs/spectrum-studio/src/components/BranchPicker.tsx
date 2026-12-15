// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  ButtonGroup,
  Content,
  Dialog,
  DialogContainer,
  Heading,
  InlineAlert,
  Menu,
  MenuItem,
  MenuTrigger,
  PickerItem,
  Text,
  TextField,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Add from "@react-spectrum/s2/icons/Add";
import { useAtom } from "jotai";
import { useState } from "react";
import { BranchIcon } from "../assets/svgs/BranchIcon";
import { Picker } from "./fields/Picker";
import { PLACEHOLDER_BRANCHES, branchNameAtom } from "../state/view/branch";
import {
  branchNameError,
  formatBranchName,
  trimBranchName,
} from "../state/view/branchName";

const CREATE = "create-branch";
const CREATE_LABEL = "Create new branch";

/** Edit-mode branch switch; "Create new branch" opens a placeholder dialog. */
export function BranchPicker({ isCollapsed }: { isCollapsed: boolean }) {
  const [branch, setBranch] = useAtom(branchNameAtom);
  const [isCreating, setCreating] = useState(false);
  const choose = (key: string | number | null) => {
    if (key === CREATE) setCreating(true);
    else if (key != null) setBranch(String(key));
  };
  return (
    <>
      {isCollapsed ? (
        <MenuTrigger>
          <ActionButton isQuiet aria-label={`Branch: ${branch}`}>
            <BranchIcon />
          </ActionButton>
          <Menu
            aria-label="Branch"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[branch]}
            onAction={choose}
          >
            {[
              ...PLACEHOLDER_BRANCHES.map((name) => (
                <MenuItem key={name} id={name} textValue={name}>
                  <Text slot="label">{name}</Text>
                </MenuItem>
              )),
              <MenuItem key={CREATE} id={CREATE} textValue={CREATE_LABEL}>
                <Add />
                <Text slot="label">{CREATE_LABEL}</Text>
              </MenuItem>,
            ]}
          </Menu>
        </MenuTrigger>
      ) : (
        <Picker
          size="S"
          aria-label="Branch"
          selectedKey={branch}
          renderValue={() => (
            <>
              <BranchIcon />
              <Text>{branch}</Text>
            </>
          )}
          onSelectionChange={choose}
          menuWidth={240}
        >
          {[
            ...PLACEHOLDER_BRANCHES.map((name) => (
              <PickerItem key={name} id={name} textValue={name}>
                <Text slot="label">{name}</Text>
              </PickerItem>
            )),
            <PickerItem key={CREATE} id={CREATE} textValue={CREATE_LABEL}>
              <Text slot="label">{CREATE_LABEL}</Text>
            </PickerItem>,
          ]}
        </Picker>
      )}
      <DialogContainer onDismiss={() => setCreating(false)}>
        {isCreating && <CreateBranchDialog />}
      </DialogContainer>
    </>
  );
}

function CreateBranchDialog() {
  const [name, setName] = useState("");
  const error = branchNameError(name, PLACEHOLDER_BRANCHES);
  const canCreate = !error && trimBranchName(name) !== "";
  return (
    <Dialog size="S">
      {({ close }) => (
        <>
          <Heading slot="title">{CREATE_LABEL}</Heading>
          <Content>
            <div
              className={style({
                display: "flex",
                flexDirection: "column",
                rowGap: 16,
              })}
            >
              <InlineAlert variant="notice">
                <Content>FPO: Feature not implemented</Content>
              </InlineAlert>
              <TextField
                label="Branch name"
                value={name}
                onChange={(value) => setName(formatBranchName(value))}
                isInvalid={error != null}
                errorMessage={error}
                validationBehavior="aria"
              />
            </div>
          </Content>
          <ButtonGroup>
            <Button variant="secondary" onPress={close}>
              Cancel
            </Button>
            <Button variant="accent" isDisabled={!canCreate} onPress={close}>
              Create
            </Button>
          </ButtonGroup>
        </>
      )}
    </Dialog>
  );
}
