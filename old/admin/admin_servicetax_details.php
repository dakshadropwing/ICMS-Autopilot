<?php
include("session_making.php");
 include("tax_action.php");	
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />

<script language="javascript">
function check()
{
valid=document.form1;
 if(valid.desc.value=="")
 {
	  alert("please enter tax amount");
	   valid.desc.focus(); 
	   return false;	
 } 
 
   var str4=valid.amount.value;
	str4=str4.toString();
    if(valid.amount.value=="") 
	{ 
	 alert("Please enter mobileno");
	valid.amount.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("Phone no must be in number");
	 valid.amount.focus(); 
	 return false;	
	}
 }
 </script>
<body>

<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tax Details </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="" onSubmit="return check();">
                       <table width="391" height="141" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Service Tax Desc</td>
                           <td align="left" valign="middle"><label>
                             <input name="desc" type="text" id="desc" size="15" />
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Tax Amount</td>
                           <td align="left" valign="middle"><label>
                             <input name="amount" type="text" id="amount" size="15" />
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Status</td>
                           <td align="left" valign="middle"><label>
                             <select name="status" id="status">
                               <option value="0" selected="selected">-[select]-</option>
                               <option value="Active">Active</option>
                               <option value="InActive">InActive</option>
                             </select>
                           </label></td>
                         </tr>
                         <tr>
                           <td colspan="2" align="center" valign="middle"><label>
                             <input type="submit" name="tax_submit" id="tax_submit" value="Submit" />
                           </label></td>
                         </tr>
                       </table>
                                          </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
