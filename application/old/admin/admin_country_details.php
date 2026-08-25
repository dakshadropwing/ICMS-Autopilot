<?php
 include("zoncon_action.php");	
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript">
function checkven()
{
valid=document.vendorForm;
 if(valid.vname.value=="")
 {
	  alert("please enter vendor name");
	   valid.vname.focus(); 
	   return false;	
 } 
 
 
 var str4=valid.fcharge.value;
	str4=str4.toString();
    if(valid.fcharge.value=="") 
	{ 
	 alert("Please enter charge");
	valid.fcharge.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("fuel must be in number");
	 valid.fcharge.focus(); 
	 return false;	
	}
 }
 </script>
<script type="text/javascript" language="javascript">
 var rowcountt=2;
function addingfun()
{		
	//alert("sorrry");
	
	var newRow=document.getElementById("mmt").insertRow(rowcountt);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(rowcountt);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<input type='text' name='coun_"+rowcountt+"'>";
	document.vendorForm.addrow.value=rowcountt;
	rowcountt++;
	
}
</script>


<style type="text/css">
<!--
.style1 {color: #000000}
-->
</style>
<body>
<table width="626" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="686" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="632" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="vendorForm" name="vendorForm" method="post" action="" onSubmit="return checkven();">
                       <table width="345" height="60" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td width="345" height="30" align="center" valign="middle" class="formtxt"><table width="71%" height="50" border="0" cellpadding="0" cellspacing="0" id="mmt">
                             <tr>
                               <td width="27%" align="center" valign="middle" class="tttxp">Sl.No</td>
                               <td width="58%" align="left" valign="middle" class="tttxp">country name</td>
                               <td width="15%"><input type="hidden" name="addrow" id="addrow" value="1">
                               <input type="button" name="addcoun" id="addcoun" value="Add" onClick="addingfun()" /></td>
                             </tr>
                             <tr>
                               <td align="center"><span class="style1">1</span></td>
                               <td align="center" valign="middle"><input type="text" name="coun_1" id="coun_1" /></td>
                               <td height="22">&nbsp;</td>
                             </tr>
                           </table></td>
                         </tr>
                         <tr>
                           <td height="30" align="center" valign="middle"><label>
                             <input type="submit" name="zonecountry" id="zonecountry" value="Submit" />
                           </label></td>
                         </tr>
                       </table>
            </form>          </td>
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
    <td align="center" valign="top">&nbsp;</td>
  </tr>
</table>
</body>
</html>
