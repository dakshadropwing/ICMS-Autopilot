<?php
 include('destination_action.php');
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script type="text/javascript" language="javascript">
 var rowcountt=2;
function sweitaddfn()
{		
	
	var newRow=document.getElementById("emt").insertRow(rowcountt);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(rowcountt);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<select name='stuff_"+rowcountt+"'><option>-[select]-</option><option value='DOX'>DOX</option><option value='NDOX'>NDOX</option><option value='ADDNL'>ADDNL</option></select>";
	oCell=newRow.insertCell(2);
	oCell.innerHTML="<input type='text' size='15' name='weit_"+rowcountt+"'>";
	oCell=newRow.insertCell(3);
	oCell.innerHTML="<input type='text' size='15' name='rate_"+rowcountt+"'>";
	document.form1.addrow.value=rowcountt;
	rowcountt++;
	
}
</script>

<body>
<table width="686" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td width="686" align="center" valign="top">&nbsp;</td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="686" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="632" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Rate Entry</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="" onSubmit="return check();">
                       <table width="400" height="170" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td height="10" colspan="3" align="left" valign="middle" bgcolor="#F4F4F4" class="formtxt">&nbsp;</td>
                         </tr>
                         
                         <tr>
                           <td height="20" colspan="3" align="center" valign="middle" bgcolor="#F4F4F4" class="formtxt"><table width="387" height="70" border="0" cellpadding="0" cellspacing="0" id="emt">
                             <tr>
                               <td width="99" height="41" class="tttxp">Sl no </td>
                               <td class="tttxp">Package</td>
                               <td class="tttxp">Weight</td>
                               <td width="90" height="41" class="tttxp">Rate</td>
                             </tr>
                             <tr>
                               <td height="26" align="center" valign="middle">1</td>
                               <td width="91" height="27" align="right" valign="middle"><!--<input name="stuff_1" type="text" id="stuff_1" size="15">-->
                                 <select name="stuff_1" id="stuff_1">
                                   <option value="-[select]-">-[select]-</option>
                                   <option value="DOX">DOX</option>
                                   <option value="NDOX">NDOX</option>
                                   <option value="ADDNL">ADDNL</option>
                               </select></td>
                               <td width="90" align="right" valign="middle"><input name="weit_1" type="text" id="weit_1" size="15"></td>
                               <td height="27" align="left" valign="middle">
							   <input name="rate_1" type="text" id="rate_1" size="15">                               </td>
                               <td width="17" height="27" align="right" valign="middle">
							   <input type="hidden" name="addrow" id="addrow" value="1">                               </td>
                             </tr>
                           </table></td>
                         </tr>
                         <tr>
                           <td height="20" colspan="3" align="right" valign="middle" bgcolor="#F4F4F4" class="formtxt">
						   <input name="addval" type="button" id="addval" value="Add" onClick="sweitaddfn()"></td>
                         </tr>
                         <tr>
                           <td height="20" colspan="3" align="left" valign="middle" bgcolor="#F4F4F4" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="3" align="center" valign="middle" bgcolor="#F4F4F4" class="formtxt">
						   <input type="submit" name="rate_submit" id="rate_submit" value="Submit" /></td>
                         </tr>
              </table>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $r;?></td>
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
